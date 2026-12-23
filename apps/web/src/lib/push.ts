import { db } from "@web/db";
import { pushTokens } from "@web/db/schema/notifications";
import { userSettings, webPushSubscriptions } from "@web/db/schema/settings";
import type {
  AlertChannel,
  AlertKind,
  AlertPreferences,
} from "@web/lib/data/settings/types";
import { isEmailAlert } from "@web/lib/data/settings/types";
import { sendEmails } from "@web/lib/email";
import { inArray } from "drizzle-orm";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { after } from "next/server";
import { sendNotification, WebPushError } from "web-push";

const expo = new Expo();

const DAY_SECONDS = 24 * 60 * 60;

export type Push = {
  /** What it is about: people choose where each kind arrives. */
  kind: AlertKind;
  title: string;
  body: string;
  /** The app screen a tap opens, e.g. "/orders/TK-1041". */
  url: string;
};

/** Whether browser alerts are set up on this server. */
export const canPushToWeb = () =>
  !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && !!process.env.VAPID_PRIVATE_KEY;

/** Whether this kind arrives there. Everything it can reach is on until someone turns it off. */
export const wantsAlert = (
  alerts: AlertPreferences | undefined,
  kind: AlertKind,
  channel: AlertChannel,
) =>
  (channel !== "email" || isEmailAlert(kind)) &&
  (alerts?.[kind]?.[channel] ?? true);

/** Whether `at` is in someone's quiet hours, Singapore time. They can cross midnight. */
export function isQuietAt(
  settings:
    | Pick<
        typeof userSettings.$inferSelect,
        "quietHours" | "quietFrom" | "quietUntil"
      >
    | undefined,
  at: Date,
) {
  if (!settings?.quietHours) return false;
  const { quietFrom: from, quietUntil: until } = settings;
  // Singapore is always 8 hours ahead of UTC
  const hour = (at.getUTCHours() + 8) % 24;
  return from <= until
    ? hour >= from && hour < until
    : hour >= from || hour < until;
}

/** The web page showing the same thing as an app screen. */
export function webPath(appPath: string) {
  const [, section, page, id] = appPath.split("/");
  if (section === "orders")
    return page === "chat"
      ? `/dashboard/orders/${id}/chat`
      : `/dashboard/orders/${page}`;
  if (page === "request") return `/maker/requests/${id}`;
  return page === "chat" ? `/maker/jobs/${id}/chat` : `/maker/jobs/${page}`;
}

/**
 * Alerts these people on every phone and browser they get alerts on, and by
 * email, once the response has gone out: a slow or failed alert never holds up
 * or breaks the action that caused it. Only emails are retried.
 */
export function notify(userIds: (string | null | undefined)[], push: Push) {
  const ids = [...new Set(userIds.filter((id) => !!id))] as string[];
  if (ids.length === 0) return;
  after(() =>
    send(ids, push).catch((error) =>
      console.error("[push] couldn't send", { kind: push.kind }, error),
    ),
  );
}

async function send(userIds: string[], push: Push) {
  const rows = await db
    .select()
    .from(userSettings)
    .where(inArray(userSettings.userId, userIds));
  const settings = new Map(rows.map((row) => [row.userId, row]));
  const wanting = (channel: AlertChannel) =>
    userIds.filter((id) =>
      wantsAlert(settings.get(id)?.alerts, push.kind, channel),
    );
  const now = new Date();
  const isQuiet = (userId: string) => isQuietAt(settings.get(userId), now);

  const results = await Promise.allSettled([
    sendToPhones(wanting("phone"), push, isQuiet),
    sendToBrowsers(wanting("web"), push, isQuiet),
    sendToInboxes(wanting("email"), push),
  ]);
  for (const result of results)
    if (result.status === "rejected")
      console.error("[push] couldn't send", { kind: push.kind }, result.reason);
}

/** Quiet hours don't hold emails back: they only silence sounds. */
async function sendToInboxes(userIds: string[], push: Push) {
  const { kind, title, body, url } = push;
  if (!isEmailAlert(kind)) return;
  await sendEmails(
    userIds.map((userId) => ({
      type: "alert",
      userId,
      kind,
      title,
      body,
      path: webPath(url),
      orderId: url.split("/").at(-1) ?? "",
    })),
  );
}

type IsQuiet = (userId: string) => boolean;

async function sendToPhones(userIds: string[], push: Push, isQuiet: IsQuiet) {
  if (userIds.length === 0) return;
  const rows = await db
    .select({
      token: pushTokens.token,
      userId: pushTokens.userId,
      hasQuietChannel: pushTokens.hasQuietChannel,
    })
    .from(pushTokens)
    .where(inArray(pushTokens.userId, userIds));
  const messages: ExpoPushMessage[] = rows.map(
    ({ token, userId, hasQuietChannel }) => ({
      to: token,
      title: push.title,
      body: push.body,
      data: { url: push.url },
      sound: isQuiet(userId) ? null : "default",
      // Android takes sound from the app's channel, not from the push
      channelId: isQuiet(userId) && hasQuietChannel ? "quiet" : "orders",
      // Android holds normal ones back while the phone sleeps
      priority: "high",
    }),
  );
  for (const chunk of expo.chunkPushNotifications(messages)) {
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      for (const ticket of tickets)
        if (
          ticket.status === "error" &&
          ticket.details?.error !== "DeviceNotRegistered"
        )
          // Never the message: it can hold the phone's token
          console.error("[push] Expo refused a push", {
            error: ticket.details?.error,
          });
      // The app was deleted or notifications turned off: stop sending there.
      const gone = tickets.flatMap((ticket, i) =>
        ticket.status === "error" &&
        ticket.details?.error === "DeviceNotRegistered"
          ? [chunk[i].to as string]
          : [],
      );
      if (gone.length > 0)
        await db.delete(pushTokens).where(inArray(pushTokens.token, gone));
    } catch (error) {
      console.error("[push] couldn't send to phones", error);
    }
  }
}

async function sendToBrowsers(userIds: string[], push: Push, isQuiet: IsQuiet) {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey || userIds.length === 0) return;
  const browsers = await db
    .select()
    .from(webPushSubscriptions)
    .where(inArray(webPushSubscriptions.userId, userIds));
  const gone: string[] = [];
  await Promise.all(
    browsers.map(async ({ endpoint, p256dh, auth, userId }) => {
      try {
        await sendNotification(
          { endpoint, keys: { p256dh, auth } },
          JSON.stringify({
            title: push.title,
            body: push.body,
            url: webPath(push.url),
            silent: isQuiet(userId),
          }),
          {
            vapidDetails: {
              subject: "https://tinkroo.com",
              publicKey,
              privateKey,
            },
            // A browser that opens days later needs no old news
            TTL: DAY_SECONDS,
            timeout: 10_000,
          },
        );
      } catch (error) {
        const status =
          error instanceof WebPushError ? error.statusCode : undefined;
        // The browser unsubscribed or its data was cleared
        if (status === 404 || status === 410) gone.push(endpoint);
        // Never the endpoint: anyone who has it could send to that browser
        else
          console.error("[push] couldn't send to a browser", {
            service: new URL(endpoint).hostname,
            status,
            message: error instanceof Error ? error.message : undefined,
          });
      }
    }),
  );
  if (gone.length > 0)
    await db
      .delete(webPushSubscriptions)
      .where(inArray(webPushSubscriptions.endpoint, gone));
}
