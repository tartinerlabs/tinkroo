import { FieldGroup, ListItem, Text } from "@expo/ui";
import { initialsOf, useMakerMode } from "@mobile/components/account-button";
import { CloseToolbar } from "@mobile/components/header-actions";
import { ModelTile } from "@mobile/components/model-tile";
import { Detail, logInRow, SettingsForm } from "@mobile/components/settings";
import { models } from "@mobile/data/mock";
import { useProfile } from "@mobile/data/store";
import { authClient } from "@mobile/lib/auth-client";
import { switchMode } from "@mobile/lib/mode";
import { getPushToken, useNotificationStatus } from "@mobile/lib/notifications";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import brand from "@tinkroo/brand";
import { type Href, router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Avatar, useThemeColor } from "heroui-native";
import { type ComponentProps, useTransition } from "react";
import { Alert, View } from "react-native";

const notificationLabel = {
  granted: "On",
  denied: "Off",
  undetermined: "Not set",
} as const;

type SectionRow = {
  label: string;
  href: Href;
  icon: ComponentProps<typeof SymbolView>["name"];
  value?: string;
};

export default function SettingsScreen() {
  const { toast } = useToast();
  const [link, muted] = useThemeColor(["link", "muted"]);
  const { data } = authClient.useSession();
  // Logged in only when the session carries a user; the client can return
  // an object without one (e.g. when the API is unreachable).
  const user = data?.user;
  const { isMaker, mode } = useMakerMode();
  const { profile, isLoaded, clear: clearProfile } = useProfile();
  const queryClient = useQueryClient();
  const [notifications] = useNotificationStatus();
  const [isPending, startTransition] = useTransition();
  const trpc = useTRPC();
  const { data: requests } = useQuery({
    ...trpc.settings.requests.get.queryOptions(),
    enabled: !!user && isMaker,
  });
  const { mutateAsync: unregisterPush } = useMutation(
    trpc.notifications.unregisterPushToken.mutationOptions(),
  );

  const logout = () =>
    Alert.alert(
      `Log out of ${brand.name}?`,
      "Your saved models, cart and orders stay in your account.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log out",
          onPress: () =>
            startTransition(async () => {
              // The next person on this phone mustn't get this account's
              // notifications. Nothing to stop when they were never on.
              if (notifications === "granted")
                await getPushToken()
                  .then((token) => unregisterPush({ token }))
                  .catch(() => {});
              // Network failures throw rather than return an error.
              try {
                const { error } = await authClient.signOut();
                if (error) {
                  toast.show({ label: "Couldn't log out. Try again." });
                  return;
                }
                // Leaves nothing account-specific behind for the next person
                // on this phone. Saved, the cart and the postal code stay in
                // the account.
                clearProfile();
                queryClient.clear();
              } catch {
                toast.show({ label: "Couldn't log out" });
              }
            }),
        },
      ],
    );

  const you: SectionRow[] = [
    ...(user
      ? [
          {
            label: "Account",
            href: "/settings/account",
            icon: { ios: "person", android: "person" },
          } satisfies SectionRow,
        ]
      : []),
    {
      label: "Notifications",
      href: "/settings/notifications",
      icon: { ios: "bell", android: "notifications" },
      value: notifications && notificationLabel[notifications],
    },
    ...(user
      ? [
          {
            label: "Privacy and safety",
            href: "/settings/privacy",
            icon: { ios: "lock.shield", android: "shield_lock" },
          } satisfies SectionRow,
        ]
      : []),
  ];
  const shopping: SectionRow[] = [
    {
      label: "Ordering",
      href: "/settings/ordering",
      icon: { ios: "bag", android: "shopping_bag" },
      value: isLoaded ? (profile?.area ?? "Add postal code") : undefined,
    },
    ...(user
      ? [
          {
            label: "Payments and receipts",
            href: "/settings/payments",
            icon: { ios: "creditcard", android: "credit_card" },
          } satisfies SectionRow,
        ]
      : []),
  ];
  const maker: SectionRow[] = [
    {
      label: "Print requests",
      href: "/settings/requests",
      icon: { ios: "tray", android: "inbox" },
      value: !requests
        ? undefined
        : !requests.acceptingJobs
          ? "Off"
          : requests.breakUntil
            ? "On a break"
            : "On",
    },
    {
      label: "Payouts",
      href: "/settings/payouts",
      icon: { ios: "banknote", android: "payments" },
    },
    {
      label: "Your Maker setup",
      href: "/maker-setup",
      icon: { ios: "printer", android: "print" },
    },
  ];

  const row = ({ label, href, icon, value }: SectionRow) => (
    <ListItem
      key={label}
      leading={<SymbolView name={icon} size={22} tintColor={muted} />}
      trailing={<Detail value={value} />}
      onPress={() => router.push(href)}
    >
      {label}
    </ListItem>
  );

  return (
    <>
      <CloseToolbar label="Close" />
      <SettingsForm>
        <FieldGroup.Section>
          {user ? (
            <ListItem
              leading={
                <Avatar size="lg" alt={user.name}>
                  {user.image ? (
                    <Avatar.Image source={{ uri: user.image }} />
                  ) : null}
                  <Avatar.Fallback>{initialsOf(user.name)}</Avatar.Fallback>
                </Avatar>
              }
              supportingText={user.email}
            >
              <Text textStyle={{ fontSize: 20, fontWeight: "600" }}>
                {user.name}
              </Text>
            </ListItem>
          ) : (
            logInRow(link)
          )}
          {user ? null : (
            <FieldGroup.SectionFooter>
              <Text>
                Log in to order prints and see your saved models on all your
                devices.
              </Text>
            </FieldGroup.SectionFooter>
          )}
        </FieldGroup.Section>

        {isMaker ? (
          <FieldGroup.Section>
            <ListItem
              leading={
                <SymbolView
                  name={
                    mode === "maker"
                      ? { ios: "bag", android: "shopping_bag" }
                      : { ios: "printer", android: "print" }
                  }
                  size={22}
                  tintColor={link}
                />
              }
              supportingText={
                mode === "maker"
                  ? "Your saved models, cart and orders"
                  : "Your requests and jobs"
              }
              onPress={() =>
                switchMode(mode === "maker" ? "shopping" : "maker")
              }
              trailing={<Detail />}
            >
              <Text textStyle={{ color: link, fontWeight: "600" }}>
                {mode === "maker" ? "Switch to shopping" : "Switch to Maker"}
              </Text>
            </ListItem>
          </FieldGroup.Section>
        ) : null}

        <FieldGroup.Section title="You">{you.map(row)}</FieldGroup.Section>
        <FieldGroup.Section title="Shopping">
          {shopping.map(row)}
        </FieldGroup.Section>

        {isMaker ? (
          <FieldGroup.Section title="Maker">
            {maker.map(row)}
          </FieldGroup.Section>
        ) : (
          <FieldGroup.Section title="Become a Maker">
            <ListItem
              supportingText="Print for people near you. You stay a customer too."
              trailing={
                <View accessible={false} className="flex-row gap-2 pl-2">
                  {models.slice(0, 3).map((model) => (
                    <ModelTile
                      key={model.id}
                      image={model.image}
                      hex={model.hex}
                      size={44}
                    />
                  ))}
                </View>
              }
            >
              <Text textStyle={{ fontSize: 17, fontWeight: "600" }}>
                Have a 3D printer?
              </Text>
            </ListItem>
            <ListItem
              onPress={() => router.push("/maker-setup")}
              trailing={<Detail />}
            >
              <Text textStyle={{ color: link }}>Set up as a Maker</Text>
            </ListItem>
          </FieldGroup.Section>
        )}

        <FieldGroup.Section>
          {row({
            label: "Help and legal",
            href: "/settings/help",
            icon: { ios: "questionmark.circle", android: "help" },
          })}
        </FieldGroup.Section>

        {user ? (
          <FieldGroup.Section>
            <ListItem onPress={isPending ? undefined : logout}>
              <Text textStyle={{ color: link }}>Log out</Text>
            </ListItem>
          </FieldGroup.Section>
        ) : null}
      </SettingsForm>
    </>
  );
}
