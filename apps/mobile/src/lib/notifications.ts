import { authClient } from "@mobile/lib/auth-client";
import { getMode, type Mode, setMode } from "@mobile/lib/mode";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import {
  AndroidImportance,
  addNotificationReceivedListener,
  addNotificationResponseReceivedListener,
  clearLastNotificationResponse,
  getExpoPushTokenAsync,
  getLastNotificationResponse,
  getPermissionsAsync,
  IosAuthorizationStatus,
  type Notification,
  type NotificationPermissionsStatus,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from "expo-notifications";
import { type Href, router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

/**
 * "undetermined": we may still show the system prompt.
 * "granted": notifications are on.
 * "denied": only the Settings app can turn them on.
 */
export type NotificationStatus = "undetermined" | "granted" | "denied";

const toStatus = (
  settings: NotificationPermissionsStatus,
): NotificationStatus => {
  if (
    settings.granted ||
    settings.ios?.status === IosAuthorizationStatus.PROVISIONAL
  ) {
    return "granted";
  }
  return settings.canAskAgain ? "undetermined" : "denied";
};

export async function getNotificationStatus() {
  return toStatus(await getPermissionsAsync());
}

/**
 * Where Android puts every alert outside quiet hours. High importance shows a
 * banner, as on iPhone; Android keeps the first importance a channel gets.
 * The server's push.ts sends to it by this id.
 */
const createOrdersChannel = () =>
  setNotificationChannelAsync("orders", {
    name: "Orders",
    importance: AndroidImportance.HIGH,
  });

/**
 * Android takes a notification's sound from its channel, so quiet hours need
 * a silent one. The server's push.ts sends to it by this id.
 */
const createQuietChannel = () =>
  setNotificationChannelAsync("quiet", {
    name: "Quiet hours",
    importance: AndroidImportance.LOW,
    sound: null,
    enableVibrate: false,
  });

/** Shows the system prompt. Call it only after the customer asked for notifications. */
export async function requestNotifications() {
  // Android 13+ shows the prompt only once a channel exists.
  if (Platform.OS === "android") await createOrdersChannel();
  return toStatus(await requestPermissionsAsync());
}

/**
 * The current permission, read again whenever the app comes back to the
 * front (the customer may have changed it in Settings). Undefined while loading.
 */
export function useNotificationStatus() {
  const [status, setStatus] = useState<NotificationStatus>();

  useEffect(() => {
    const read = () =>
      getNotificationStatus()
        .then(setStatus)
        .catch(() => setStatus("undetermined"));
    read();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") read();
    });
    return () => subscription.remove();
  }, []);

  return [status, setStatus] as const;
}

/** This phone's Expo push token. Throws when it can't get one, e.g. offline. */
export async function getPushToken() {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  return (await getExpoPushTokenAsync({ projectId })).data;
}

/**
 * Push notifications: tells the server this phone's token while someone is
 * logged in with notifications on, a notification that arrives while the app
 * is open fetches what's on screen again, and a tapped notification opens the
 * screen it is about.
 */
export function usePushNotifications() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const loggedIn = !!authClient.useSession().data?.user;
  const [status] = useNotificationStatus();
  const { toast } = useToast();
  const { mutateAsync: register } = useMutation(
    trpc.notifications.registerPushToken.mutationOptions(),
  );

  useEffect(() => {
    if (!loggedIn || status !== "granted") return;
    let isRegistered = false;
    const registerPhone = async () => {
      const token = await getPushToken();
      if (Platform.OS !== "android") {
        await register({ token });
        isRegistered = true;
        return;
      }
      // Without it, Android shows alerts in a channel of its own.
      await createOrdersChannel().catch(() => {});
      // The server only sends to the quiet channel once told it exists.
      const hasQuietChannel = await createQuietChannel().then(
        () => true,
        () => false,
      );
      await register({ token, hasQuietChannel });
      isRegistered = true;
    };
    registerPhone().catch(() => {});
    // It failed, e.g. offline: tried again when the app comes to the front.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && !isRegistered) registerPhone().catch(() => {});
    });
    return () => subscription.remove();
  }, [loggedIn, status, register]);

  useEffect(() => {
    const open = (notification: Notification) => {
      const data = notification.request.content.data?.url;
      if (typeof data === "string") {
        // Requests have their own tab now; older servers send /jobs/request/.
        const url = data.replace(/^\/jobs\/request\//, "/requests/");
        // Request and job updates open Maker mode; order updates, shopping.
        const mode: Mode = /^\/(jobs|requests)\//.test(url)
          ? "maker"
          : "shopping";
        if (mode !== getMode()) {
          setMode(mode);
          toast.show({
            label:
              mode === "maker" ? "Switched to Maker" : "Switched to shopping",
          });
        }
        clearLastNotificationResponse();
        // Changing mode and starting the app each open a first tab, which
        // would replace this screen. Let that happen before opening it.
        setTimeout(() => router.push(url as Href, { withAnchor: true }));
      }
    };
    // Tapped while the app was closed: it opened the app.
    const response = getLastNotificationResponse();
    if (response?.notification) open(response.notification);
    const subscription = addNotificationResponseReceivedListener((r) =>
      open(r.notification),
    );
    return () => subscription.remove();
  }, [toast]);

  // Something about this user changed: refetch the queries on screen; the
  // rest refetch when next shown.
  useEffect(() => {
    const subscription = addNotificationReceivedListener(() =>
      queryClient.invalidateQueries(),
    );
    return () => subscription.remove();
  }, [queryClient]);
}
