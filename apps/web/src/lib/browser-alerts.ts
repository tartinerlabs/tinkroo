"use client";

import { toast } from "@heroui/react";
import {
  isBrowserSubscribedAction,
  removeBrowserSubscriptionAction,
  saveBrowserSubscriptionAction,
} from "@web/app/dashboard/(customer)/settings/notifications/actions";
import { useEffect, useState, useTransition } from "react";

type BrowserAlertsState =
  | "checking"
  | "on"
  | "off"
  /** The person refused notifications: only their browser's settings can undo it. */
  | "blocked"
  | "unsupported"
  /** iPhones and iPads only allow alerts once the site is on the Home Screen. */
  | "needsHomeScreen";

const isAppleTouchDevice = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPads say they are Macs, which have no touch screen
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

async function currentSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function readState(): Promise<BrowserAlertsState> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  )
    return isAppleTouchDevice() &&
      !window.matchMedia("(display-mode: standalone)").matches
      ? "needsHomeScreen"
      : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const subscription = await currentSubscription();
  if (!subscription) return "off";
  // It may belong to another account that used this browser
  return (await isBrowserSubscribedAction(subscription.endpoint))
    ? "on"
    : "off";
}

async function subscribeBrowser(): Promise<BrowserAlertsState> {
  // First, while the click still counts: Safari only asks straight after one
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    return permission === "denied" ? "blocked" : "off";
  await navigator.serviceWorker.register(
    new URL("./service-worker.js", import.meta.url),
    { scope: "/" },
  );
  const registration = await navigator.serviceWorker.ready;
  // Start afresh: an old one may be another account's, or made with an old key
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  });
  const { endpoint, keys } = subscription.toJSON();
  const result = await saveBrowserSubscriptionAction({
    endpoint: endpoint ?? "",
    p256dh: keys?.p256dh ?? "",
    auth: keys?.auth ?? "",
  });
  if (result.ok) return "on";
  await subscription.unsubscribe();
  toast.danger(result.error);
  return "off";
}

/** Stops alerts in this browser. */
export async function forgetBrowser() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const results = await Promise.allSettled([
    removeBrowserSubscriptionAction(subscription.endpoint),
    subscription.unsubscribe(),
  ]);
  // Either one stops the alerts
  if (results.every((result) => result.status === "rejected"))
    throw new Error("Couldn't unsubscribe this browser");
}

/** Whether alerts show in this browser, and ways to turn them on and off. */
export function useBrowserAlerts() {
  const [state, setState] = useState<BrowserAlertsState>("checking");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let isStale = false;
    readState()
      .catch(() => "off" as const)
      .then((next) => {
        if (!isStale) setState(next);
      });
    return () => {
      isStale = true;
    };
  }, []);

  function change(run: () => Promise<BrowserAlertsState>, failure: string) {
    startTransition(async () => {
      try {
        setState(await run());
      } catch (error) {
        console.error("[alerts]", error);
        toast.danger(failure);
      }
    });
  }

  return {
    state,
    isPending,
    turnOn: () =>
      change(
        subscribeBrowser,
        "Couldn't turn on alerts in this browser. Check your connection and try again.",
      ),
    turnOff: () =>
      change(async () => {
        await forgetBrowser();
        return "off";
      }, "Couldn't turn off alerts in this browser. Try again."),
  };
}
