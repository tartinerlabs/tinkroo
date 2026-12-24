import { Button, FieldGroup, ListItem, Switch, Text } from "@expo/ui";
import {
  controlSize,
  scrollContentBackground,
} from "@expo/ui/swift-ui/modifiers";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host, rowView } from "@mobile/components/host";
import {
  type MakerSetup,
  SETUP_STEPS,
  SetupFallback,
  type SetupStep,
  STEP_COPY,
  STEP_HREF,
  saveFailed,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { sgd } from "@mobile/data/orders";
import { authClient } from "@mobile/lib/auth-client";
import { switchMode, useMode } from "@mobile/lib/mode";
import {
  requestNotifications,
  useNotificationStatus,
} from "@mobile/lib/notifications";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createURL } from "expo-linking";
import { router, Stack } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openAuthSessionAsync } from "expo-web-browser";
import { useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { useState, useTransition } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  View,
} from "react-native";

/** One line under a finished step, as on the web. */
function summary(step: SetupStep, { profile, options }: MakerSetup) {
  const materialName = (id: string) =>
    options.materials.find((m) => m.id === id)?.name ?? id;
  if (step === "profile") {
    const p = profile.profile;
    if (!p) return "";
    return [
      p.displayName,
      p.kind === "business" ? "Registered business" : "Individual",
      p.yearsExperience !== undefined &&
        `${p.yearsExperience} ${p.yearsExperience === 1 ? "year" : "years"} printing`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (step === "printers")
    return profile.printers
      .map(
        (p) =>
          p.nickname ||
          (p.brand === "Other" ? p.model : `${p.brand} ${p.model}`),
      )
      .join(" · ");
  if (step === "filament")
    return profile.stock
      .filter((s) => s.colours.length > 0)
      .map((s) => {
        const n = s.colours.length;
        return `${materialName(s.material)} (${n} ${n === 1 ? "colour" : "colours"})`;
      })
      .join(" · ");
  if (step === "pickup") return `${profile.area} · ${profile.postalCode}`;
  const prices = profile.prices;
  if (!prices) return "";
  return [
    `Min ${sgd(prices.minOrderCents)}`,
    `Setup ${sgd(prices.setupFeeCents)}`,
    ...Object.entries(prices.perGramCents).map(
      ([id, cents = 0]) => `${materialName(id)} ${sgd(cents)}/g`,
    ),
  ].join(" · ");
}

/** Printers added without a photo, if any, as on the web. */
function photosNeeded({ profile }: MakerSetup) {
  const missing = profile.printers.filter((p) => !p.photos?.printer);
  if (missing.length === 0) return undefined;
  const names = missing
    .map(
      (p) =>
        p.nickname || (p.brand === "Other" ? p.model : `${p.brand} ${p.model}`),
    )
    .join(", ");
  return `Add a photo of each printer. Still needed: ${names}.`;
}

export default function MakerSetupScreen() {
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  const { data, isPending: isSessionPending } = authClient.useSession();
  // Logged in only when the session carries a user.
  const session = data?.user ? data : null;
  const setup = useMakerSetup(!!session);

  const close = <CloseToolbar label="Close" />;

  if (isSessionPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        {close}
        <ActivityIndicator accessibilityLabel="Loading" />
      </View>
    );
  }

  if (!session) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        {close}
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "person.crop.circle", android: "account_circle" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Log in to become a Maker
            </EmptyState.Title>
            <EmptyState.Description>
              Your Maker setup is kept with your account. You stay a customer
              too.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label="Log in"
                modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
                onPress={() => router.push("/login")}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  if (!setup.data) {
    return (
      <View className="flex-1 bg-background">
        {close}
        <SetupFallback setup={setup} />
      </View>
    );
  }

  return (
    <>
      {close}
      <Overview setup={setup.data} />
    </>
  );
}

function Overview({ setup }: { setup: MakerSetup }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const background = useThemeColor("background");
  const [accent, link, success, muted] = useThemeColor([
    "accent",
    "link",
    "success",
    "muted",
  ]);
  const { state, profile } = setup;
  const payoutsRow = usePayoutsRow(state);
  // Shown at once; put back if saving fails.
  const [on, setOn] = useState(state.acceptingJobs);
  const [isPending, startTransition] = useTransition();
  const mode = useMode();
  const { mutateAsync: setAcceptingJobs } = useMutation(
    trpc.maker.setAcceptingJobs.mutationOptions(),
  );

  const [notifications, setNotifications] = useNotificationStatus();
  const turnOnNotifications = () => {
    if (notifications === "denied") {
      Linking.openSettings();
      return;
    }
    requestNotifications()
      .then(setNotifications)
      .catch(() => Linking.openSettings());
  };

  const apply = (next: boolean) => {
    setOn(next);
    startTransition(async () => {
      try {
        const result = await setAcceptingJobs({ on: next });
        if (!result.ok) {
          setOn(!next);
          Alert.alert(next ? "Not turned on" : "Not turned off", result.error);
          return;
        }
        await queryClient.invalidateQueries({
          queryKey: trpc.maker.setup.queryKey(),
        });
        queryClient.invalidateQueries({
          queryKey: trpc.settings.requests.get.queryKey(),
        });
        if (!next) return;
        toast.show({ label: "You’re taking requests" });
        // Says why first; the phone's own question comes after.
        if (notifications === "undetermined" || notifications === "denied")
          Alert.alert(
            "Hear about new requests?",
            `Each request goes to the first Maker to accept. ${notifications === "denied" ? "Turn on notifications in Settings" : "Turn on notifications"} so you don't miss one.`,
            [
              { text: "Not now", style: "cancel" },
              {
                text: notifications === "denied" ? "Open Settings" : "Turn on",
                onPress: turnOnNotifications,
              },
            ],
          );
      } catch (error) {
        setOn(!next);
        saveFailed(error, next ? "Not turned on" : "Not turned off");
      }
    });
  };

  // Turning it off asks first, as on the web.
  const change = (next: boolean) => {
    if (next) {
      apply(true);
      return;
    }
    Alert.alert(
      "Stop accepting new requests?",
      "Customers won't be able to pick you. Requests already waiting stay until they expire, and jobs you've accepted aren't affected.",
      [
        { text: "Keep accepting", style: "cancel" },
        {
          text: "Stop accepting",
          style: "destructive",
          onPress: () => apply(false),
        },
      ],
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title:
            state.canGoLive || state.acceptingJobs
              ? "Your Maker setup"
              : "Become a Maker",
        }}
      />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section title="Set up six things">
            {SETUP_STEPS.map((step, i) => {
              const done = state[step];
              return (
                <ListItem
                  key={step}
                  onPress={() => router.push(STEP_HREF[step])}
                  leading={rowView(
                    <SymbolView
                      name={
                        done
                          ? {
                              ios: "checkmark.circle.fill",
                              android: "check_circle",
                            }
                          : {
                              ios: `${i + 1}.circle` as "1.circle",
                              android: `counter_${i + 1}` as "counter_1",
                            }
                      }
                      size={26}
                      tintColor={done ? success : muted}
                      accessibilityLabel={done ? "Done" : `Step ${i + 1}`}
                    />,
                  )}
                  supportingText={
                    done
                      ? summary(step, setup)
                      : (step === "printers" && photosNeeded(setup)) ||
                        `Not set up. ${STEP_COPY[step].help}`
                  }
                  trailing={
                    Platform.OS === "ios" ? (
                      <SymbolView
                        name={{
                          ios: "chevron.right",
                          android: "chevron_right",
                        }}
                        size={13}
                        weight="semibold"
                        tintColor={muted}
                      />
                    ) : undefined
                  }
                >
                  <Text textStyle={{ fontWeight: "600" }}>
                    {STEP_COPY[step].title}
                  </Text>
                </ListItem>
              );
            })}
            {payoutsRow}
            <FieldGroup.SectionFooter>
              <Text>
                {`${state.doneCount} of 6 done. About 10 minutes. You stay a customer too: your Saved, Cart and Orders don't change.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section>
            <Switch
              label="Accept new requests"
              value={on}
              disabled={(!state.canGoLive && !on) || isPending}
              onValueChange={change}
            />
            <FieldGroup.SectionFooter>
              <Text>
                {on && !state.payouts
                  ? state.payoutsStarted && !state.payoutsActionNeeded
                    ? "Customers can't see you yet. Stripe is checking your details so we can pay you."
                    : "Customers can't see you yet. Finish Get paid above so we can pay you, then they can choose you."
                  : on || state.canGoLive
                    ? `Turn on to let customers near ${profile.area} pick you. Turn it off any time, like when you're away or your printers are busy.`
                    : "Turns on after your details, printers, filament, pickup area, prices and payouts are set up."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {state.acceptingJobs &&
          (notifications === "undetermined" || notifications === "denied") ? (
            <FieldGroup.Section>
              <ListItem onPress={turnOnNotifications}>
                <Text textStyle={{ color: link }}>
                  {notifications === "denied"
                    ? "Open Settings"
                    : "Turn on notifications"}
                </Text>
              </ListItem>
              <FieldGroup.SectionFooter>
                <Text>
                  {notifications === "denied"
                    ? "Notifications are off, so you could miss a request. Turn them on in Settings. Each request goes to the first Maker to accept."
                    : "Each request goes to the first Maker to accept. We'll tell you when one comes in."}
                </Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : null}

          {state.acceptingJobs && mode !== "maker" ? (
            <FieldGroup.Section>
              <ListItem onPress={() => switchMode("maker")}>
                <Text textStyle={{ color: link }}>Switch to Maker mode</Text>
              </ListItem>
              <FieldGroup.SectionFooter>
                <Text>
                  See the requests sent to you and the jobs you're printing.
                  Switch back to shopping any time from Settings.
                </Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : null}
        </FieldGroup>
      </Host>
    </>
  );
}

/**
 * Step 6. Opens Stripe's hosted payouts page in the app's browser: setup
 * until payouts are on, then the Express Dashboard to see payouts and bank
 * details. A hook, not a component: a section on Android only draws a row
 * properly when the ListItem is its direct child.
 */
function usePayoutsRow(state: MakerSetup["state"]) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [success, muted] = useThemeColor(["success", "muted"]);
  const { mutateAsync: payoutsLink } = useMutation(
    trpc.maker.payoutsLink.mutationOptions(),
  );
  const { mutateAsync: refreshPayouts } = useMutation(
    trpc.maker.refreshPayouts.mutationOptions(),
  );
  const [isPending, startTransition] = useTransition();
  const kind =
    state.payouts && !state.payoutsActionNeeded ? "dashboard" : "setup";

  // Payouts are set up on Stripe's own page. Stripe sends the Maker back to
  // this screen; the status is then read from Stripe, never assumed.
  const openStripe = () =>
    startTransition(async () => {
      if (!state.profile) {
        Alert.alert(
          "Add your details first",
          "We use your name and phone to start your payouts form.",
        );
        return;
      }
      try {
        const returnUrl = createURL("maker-setup");
        const result = await payoutsLink({ kind, returnUrl });
        if (!result.ok) {
          Alert.alert("Couldn't open Stripe", result.error);
          return;
        }
        await openAuthSessionAsync(result.data.url, returnUrl);
        await refreshPayouts();
        await queryClient.invalidateQueries({
          queryKey: trpc.maker.setup.queryKey(),
        });
      } catch (error) {
        saveFailed(error, "Couldn't open Stripe");
      }
    });

  return (
    <ListItem
      onPress={openStripe}
      leading={rowView(
        <SymbolView
          name={
            state.payouts
              ? {
                  ios: "checkmark.circle.fill",
                  android: "check_circle",
                }
              : { ios: "6.circle", android: "counter_6" }
          }
          size={26}
          tintColor={state.payouts ? success : muted}
          accessibilityLabel={state.payouts ? "Done" : "Step 6"}
        />,
      )}
      supportingText={
        state.payoutsActionNeeded
          ? "Stripe needs a few more details from you."
          : state.payouts
            ? "Payouts on. See payouts and bank details on Stripe."
            : state.payoutsStarted
              ? "Stripe is checking your details. This usually takes a few minutes."
              : "Not set up. Your bank account and ID, so we can pay you. Opens Stripe."
      }
      trailing={rowView(
        isPending ? (
          <ActivityIndicator />
        ) : (
          <SymbolView
            name={{ ios: "arrow.up.right", android: "open_in_new" }}
            size={13}
            weight="semibold"
            tintColor={muted}
          />
        ),
      )}
    >
      <Text textStyle={{ fontWeight: "600" }}>Get paid</Text>
    </ListItem>
  );
}
