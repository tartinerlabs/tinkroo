import { FieldGroup, ListItem, Text } from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { initialsOf, useMakerMode } from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { useMakerSetup } from "@mobile/components/maker-setup";
import { ModelTile } from "@mobile/components/model-tile";
import { models } from "@mobile/data/mock";
import { useProfile } from "@mobile/data/store";
import { authClient } from "@mobile/lib/auth-client";
import { switchMode } from "@mobile/lib/mode";
import {
  getPushToken,
  requestNotifications,
  useNotificationStatus,
} from "@mobile/lib/notifications";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import brand from "@tinkroo/brand";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openBrowserAsync } from "expo-web-browser";
import { Avatar, Typography, useThemeColor } from "heroui-native";
import { useTransition } from "react";
import { Alert, Linking, Platform, View } from "react-native";

/** A row's current value and, on iOS, the disclosure chevron. */
function Detail({ value }: { value?: string }) {
  const muted = useThemeColor("muted");

  return (
    <View className="flex-row items-center gap-2">
      {value ? (
        <Typography color="muted" style={{ fontVariant: ["tabular-nums"] }}>
          {value}
        </Typography>
      ) : null}
      {Platform.OS === "ios" ? (
        <SymbolView
          name={{ ios: "chevron.right", android: "chevron_right" }}
          size={13}
          weight="semibold"
          tintColor={muted}
        />
      ) : null}
    </View>
  );
}

const notificationLabel = {
  granted: "On",
  denied: "Off",
  undetermined: "Not set",
} as const;

export default function ProfileScreen() {
  const { toast } = useToast();
  const background = useThemeColor("background");
  const accent = useThemeColor("accent");
  const link = useThemeColor("link");
  const danger = useThemeColor("danger");
  const { data } = authClient.useSession();
  // Logged in only when the session carries a user; the client can return
  // an object without one (e.g. when the API is unreachable).
  const session = data?.user ? data : null;
  // Set up already: the maker card stops asking them to become one, and the
  // switch between shopping and Maker mode shows at the top.
  const { isMaker, mode } = useMakerMode();
  const makerState = useMakerSetup(!!session).data?.state;
  const { profile, isLoaded, clear: clearProfile } = useProfile();
  const queryClient = useQueryClient();
  const [notifications, setNotifications] = useNotificationStatus();
  const [isPending, startTransition] = useTransition();
  const trpc = useTRPC();
  const { mutateAsync: unregisterPush } = useMutation(
    trpc.notifications.unregisterPushToken.mutationOptions(),
  );

  const openWeb = (path: string) =>
    openBrowserAsync(`${process.env.EXPO_PUBLIC_API_URL}${path}`).catch(() =>
      toast.show({ label: "Couldn't open the page" }),
    );

  /** Leaves nothing account-specific behind for the next person on this
   * phone. Saved, the cart and the postal code stay in the account. */
  const clearAccountData = () => {
    clearProfile();
    queryClient.clear();
  };

  const onNotifications = () => {
    if (notifications === undefined) return;
    if (notifications === "undetermined") {
      requestNotifications()
        .then(setNotifications)
        .catch(() => Linking.openSettings());
    } else {
      Linking.openSettings();
    }
  };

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
                clearAccountData();
              } catch {
                toast.show({ label: "Couldn't log out" });
              }
            }),
        },
      ],
    );

  const deleteAccount = () =>
    Alert.alert(
      "Delete your account?",
      "This deletes your saved models, cart, orders, chats and postal code. Open requests are cancelled. If you're a Maker, your printer setup is deleted too. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: () =>
            startTransition(async () => {
              try {
                const { error } = await authClient.deleteUser();
                if (error) {
                  // Google logins have no password, so Better Auth asks for a
                  // recent login (within a day) before deleting.
                  toast.show({
                    label:
                      error.code === "SESSION_EXPIRED"
                        ? "Log out and log in again, then delete your account"
                        : error.code === "UNSETTLED_PAYMENTS" && error.message
                          ? error.message
                          : "Couldn't delete your account. Try again.",
                  });
                  return;
                }
                clearAccountData();
                toast.show({ label: "Account deleted" });
                router.back();
              } catch {
                toast.show({ label: "Couldn't delete your account" });
              }
            }),
        },
      ],
    );

  const tiles = models.slice(0, 3);

  return (
    <Host seedColor={accent} style={{ flex: 1 }}>
      <FieldGroup
        style={{ backgroundColor: background }}
        modifiers={
          Platform.OS === "ios"
            ? [scrollContentBackground("hidden")]
            : undefined
        }
      >
        <FieldGroup.Section>
          {session ? (
            <ListItem
              leading={
                <Avatar size="lg" alt={session.user.name}>
                  {session.user.image ? (
                    <Avatar.Image source={{ uri: session.user.image }} />
                  ) : null}
                  <Avatar.Fallback>
                    {initialsOf(session.user.name)}
                  </Avatar.Fallback>
                </Avatar>
              }
              supportingText={`${session.user.email}\nLogged in with Google`}
            >
              <Text textStyle={{ fontSize: 20, fontWeight: "600" }}>
                {session.user.name}
              </Text>
            </ListItem>
          ) : (
            <ListItem onPress={() => router.push("/login")}>
              <Text textStyle={{ color: link }}>Log in</Text>
            </ListItem>
          )}
          {session ? null : (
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

        <FieldGroup.Section>
          <ListItem
            onPress={() => router.push("/postal-code")}
            trailing={
              <Detail
                value={
                  !isLoaded
                    ? undefined
                    : profile
                      ? `${profile.postalCode} · ${profile.area}`
                      : "Add"
                }
              />
            }
          >
            Postal code
          </ListItem>
          <ListItem
            onPress={onNotifications}
            trailing={
              <Detail
                value={notifications && notificationLabel[notifications]}
              />
            }
          >
            Notifications
          </ListItem>
          <ListItem
            onPress={() => router.push("/how-to-share")}
            trailing={<Detail />}
          >
            How to add models
          </ListItem>
        </FieldGroup.Section>

        <FieldGroup.Section title={isMaker ? "Maker" : "Become a Maker"}>
          <ListItem
            supportingText={
              makerState?.acceptingJobs
                ? "You're taking requests from people near you."
                : "Print for people near you. You stay a customer too."
            }
            trailing={
              <View accessible={false} className="flex-row gap-2 pl-2">
                {tiles.map((model) => (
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
              {isMaker ? "You're a Maker" : "Have a 3D printer?"}
            </Text>
          </ListItem>
          <ListItem
            onPress={() => router.push("/maker-setup")}
            trailing={<Detail />}
          >
            <Text textStyle={{ color: link }}>
              {isMaker ? "Your Maker setup" : "Set up as a Maker"}
            </Text>
          </ListItem>
        </FieldGroup.Section>

        <FieldGroup.Section>
          <ListItem onPress={() => router.push("/help")} trailing={<Detail />}>
            Help
          </ListItem>
          <ListItem onPress={() => openWeb("/terms")} trailing={<Detail />}>
            Terms
          </ListItem>
          <ListItem onPress={() => openWeb("/privacy")} trailing={<Detail />}>
            Privacy
          </ListItem>
        </FieldGroup.Section>

        {session ? (
          <FieldGroup.Section>
            <ListItem onPress={isPending ? undefined : logout}>
              <Text textStyle={{ color: link }}>Log out</Text>
            </ListItem>
            <ListItem onPress={isPending ? undefined : deleteAccount}>
              <Text textStyle={{ color: danger }}>Delete account</Text>
            </ListItem>
          </FieldGroup.Section>
        ) : null}
      </FieldGroup>
    </Host>
  );
}
