import { FieldGroup, ListItem, Text } from "@expo/ui";
import { initialsOf } from "@mobile/components/account-button";
import { rowView } from "@mobile/components/host";
import { notSaved, saveFailed } from "@mobile/components/maker-setup";
import {
  Detail,
  loadingRow,
  logInRow,
  RowAction,
  SettingsForm,
  StatusMark,
  Supporting,
  useSave,
} from "@mobile/components/settings";
import { useProfile } from "@mobile/data/profile";
import { authClient } from "@mobile/lib/auth-client";
import { getPushToken, useNotificationStatus } from "@mobile/lib/notifications";
import { pickPhoto } from "@mobile/lib/photo";
import { removePersistedQueries } from "@mobile/lib/query-persister";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import brand from "@tinkroo/brand";
import type { LoggedInDevice } from "@web/lib/data/settings/types";
import { formatDay } from "@web/lib/format";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Avatar, useThemeColor } from "heroui-native";
import { useTransition } from "react";
import { Alert } from "react-native";

export default function AccountScreen() {
  const { toast } = useToast();
  const [link, danger, muted] = useThemeColor(["link", "danger", "muted"]);
  const { data, refetch: refetchSession } = authClient.useSession();
  // Logged in only when the session carries a user.
  const user = data?.user;
  const { clear: clearProfile } = useProfile();
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const trpc = useTRPC();
  const devices = useQuery({
    ...trpc.settings.account.devices.queryOptions(),
    enabled: !!user,
  });
  const save = useSave(trpc.settings.account.devices.queryKey());
  const { mutateAsync: changePhoto, isPending: isPhotoSaving } = useMutation(
    trpc.settings.account.changePhoto.mutationOptions(),
  );
  const [notifications] = useNotificationStatus();
  const { mutateAsync: unregisterPush } = useMutation(
    trpc.notifications.unregisterPushToken.mutationOptions(),
  );
  const { mutateAsync: logOutDevice } = useMutation(
    trpc.settings.account.logOutDevice.mutationOptions(),
  );
  const { mutateAsync: logOutOthers } = useMutation(
    trpc.settings.account.logOutOtherDevices.mutationOptions(),
  );

  const addPhoto = (source: "camera" | "library") =>
    startTransition(async () => {
      let photo: string | undefined;
      try {
        photo = await pickPhoto(source);
      } catch {
        notSaved("Couldn't use that photo. Try another one.");
        return;
      }
      if (!photo) return;
      try {
        const result = await changePhoto({ photo });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        // The session cookie holds the old photo for up to 30 minutes.
        await refetchSession({ query: { disableCookieCache: true } });
      } catch (error) {
        saveFailed(error);
      }
    });

  const choosePhoto = () =>
    Alert.alert("Change photo", "Only you see it. Others see your initials.", [
      { text: "Take a photo", onPress: () => addPhoto("camera") },
      { text: "Choose from library", onPress: () => addPhoto("library") },
      { text: "Cancel", style: "cancel" },
    ]);

  /** Asks, then logs out one device, or every other one. */
  const confirmLogOut = (device?: LoggedInDevice) =>
    Alert.alert(
      device ? `Log out ${device.name}?` : "Log out everywhere else?",
      "It can take up to 30 minutes.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log out",
          onPress: () => {
            const before = devices.data ?? [];
            save(
              (list) =>
                list.filter((d) => (device ? d.id !== device.id : d.isCurrent)),
              () => before,
              () => (device ? logOutDevice({ id: device.id }) : logOutOthers()),
            );
          },
        },
      ],
    );

  const logOut = () =>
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
                await removePersistedQueries(queryClient).catch(() => {});
                router.back();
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
                  // Too long to read in a toast.
                  if (error.code === "MAKER_HAS_JOBS") {
                    Alert.alert(
                      "Email us to close your account",
                      error.message ??
                        "Your customers' orders and receipts need your Maker details. Email contact@tinkroo.com and we'll close your account.",
                    );
                    return;
                  }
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
                // Leaves nothing behind for the next person on this phone.
                clearProfile();
                queryClient.clear();
                await removePersistedQueries(queryClient).catch(() => {});
                toast.show({ label: "Account deleted" });
                router.back();
              } catch {
                toast.show({ label: "Couldn't delete your account" });
              }
            }),
        },
      ],
    );

  if (!user) {
    return (
      <SettingsForm>
        <FieldGroup.Section>{logInRow(link)}</FieldGroup.Section>
      </SettingsForm>
    );
  }

  return (
    <SettingsForm>
      <FieldGroup.Section title="Profile">
        <ListItem
          leading={rowView(
            <Avatar size="lg" alt={user.name}>
              {user.image ? (
                <Avatar.Image source={{ uri: user.image }} />
              ) : null}
              <Avatar.Fallback>{initialsOf(user.name)}</Avatar.Fallback>
            </Avatar>,
          )}
          supportingText={
            <Supporting>Only you see it. Others see your initials.</Supporting>
          }
          trailing={<RowAction label="Change" busy={isPhotoSaving} />}
          onPress={isPending ? undefined : choosePhoto}
        >
          Photo
        </ListItem>
        <ListItem
          supportingText={<Supporting>{user.name}</Supporting>}
          trailing={<Detail />}
          onPress={() => router.push("/settings/name")}
        >
          Name
        </ListItem>
        <ListItem
          supportingText={
            <Supporting>{`${user.email}. Comes from your Google account.`}</Supporting>
          }
        >
          Email
        </ListItem>
      </FieldGroup.Section>

      <FieldGroup.Section title="Logging in">
        <ListItem
          supportingText={<Supporting>{user.email}</Supporting>}
          trailing={<StatusMark>Connected</StatusMark>}
        >
          Google
        </ListItem>
      </FieldGroup.Section>

      <FieldGroup.Section title="Where you're logged in">
        {devices.data
          ? devices.data.map((device) => (
              <ListItem
                key={device.id}
                leading={rowView(
                  <SymbolView
                    name={
                      device.kind === "phone"
                        ? { ios: "iphone", android: "smartphone" }
                        : { ios: "laptopcomputer", android: "computer" }
                    }
                    size={22}
                    tintColor={muted}
                  />,
                )}
                supportingText={
                  <Supporting>
                    {device.isCurrent
                      ? "Active now"
                      : `Last active around ${formatDay(device.lastActiveAt)}`}
                  </Supporting>
                }
                trailing={
                  device.isCurrent ? undefined : <RowAction label="Log out" />
                }
                onPress={
                  device.isCurrent ? undefined : () => confirmLogOut(device)
                }
              >
                {device.isCurrent ? "This phone" : device.name}
              </ListItem>
            ))
          : loadingRow(devices, link)}
        {devices.data?.some((device) => !device.isCurrent) ? (
          <ListItem onPress={() => confirmLogOut()}>
            <Text textStyle={{ color: link }}>Log out everywhere else</Text>
          </ListItem>
        ) : null}
        <FieldGroup.SectionFooter>
          <Text>
            See one you don't know? Log it out, then change your Google
            password.
          </Text>
        </FieldGroup.SectionFooter>
      </FieldGroup.Section>

      <FieldGroup.Section title="Leaving">
        <ListItem onPress={isPending ? undefined : logOut}>
          <Text textStyle={{ color: link }}>Log out</Text>
        </ListItem>
        <ListItem onPress={isPending ? undefined : deleteAccount}>
          <Text textStyle={{ color: danger }}>Delete account</Text>
        </ListItem>
      </FieldGroup.Section>
    </SettingsForm>
  );
}
