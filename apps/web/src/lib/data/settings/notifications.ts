import "server-only";
import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { userSettings, webPushSubscriptions } from "@web/db/schema/settings";
import { getOnboarding } from "@web/lib/data/maker/setup";
import type { ActionResult } from "@web/lib/data/types";
import { canEmail } from "@web/lib/email";
import { readStopLink, type StopLink } from "@web/lib/email-stop";
import { canPushToWeb, wantsAlert } from "@web/lib/push";
import { and, eq, sql } from "drizzle-orm";
import { fail, ok } from "../result";
import { signedInSessionId, signedInUser } from "../session";
import {
  ALERT_CHANNELS,
  type AlertChannel,
  type AlertKind,
  isEmailAlert,
  JOB_ALERTS,
  ORDER_ALERTS,
} from "./types";

export type QuietHours = {
  on: boolean;
  /** Hours of the day in Singapore, 0 to 23. */
  from: number;
  until: number;
};

export type NotificationSettings = {
  /** Set up as a Maker, so alerts about print jobs apply too. */
  isMaker: boolean;
  /** False while browser alerts aren't set up on the server. */
  canPushToWeb: boolean;
  /** False while email isn't set up on the server. */
  canEmail: boolean;
  alerts: Record<AlertKind, Record<AlertChannel, boolean>>;
  quietHours: QuietHours;
};

export async function getNotificationSettings(): Promise<NotificationSettings> {
  const user = await signedInUser();
  const [[row], onboarding] = await Promise.all([
    db.select().from(userSettings).where(eq(userSettings.userId, user.id)),
    getOnboarding(),
  ]);
  const alerts = Object.fromEntries(
    [...ORDER_ALERTS, ...JOB_ALERTS].map((kind) => [
      kind,
      {
        phone: wantsAlert(row?.alerts, kind, "phone"),
        web: wantsAlert(row?.alerts, kind, "web"),
        email: wantsAlert(row?.alerts, kind, "email"),
      },
    ]),
  ) as NotificationSettings["alerts"];
  return {
    isMaker: onboarding.canGoLive || onboarding.acceptingJobs,
    canPushToWeb: canPushToWeb(),
    canEmail: canEmail(),
    alerts,
    quietHours: {
      on: row?.quietHours ?? false,
      from: row?.quietFrom ?? 22,
      until: row?.quietUntil ?? 8,
    },
  };
}

type AlertChange = { kind: AlertKind; channel: AlertChannel; on: boolean };

/** Turns one kind of alert on or off in one place. */
export async function setAlert(input: AlertChange): Promise<ActionResult> {
  const user = await signedInUser();
  const { kind, channel, on } = input;
  if (
    ![...ORDER_ALERTS, ...JOB_ALERTS].includes(kind) ||
    !ALERT_CHANNELS.includes(channel) ||
    (channel === "email" && !isEmailAlert(kind)) ||
    typeof on !== "boolean"
  )
    return fail("invalid_input", "Choose an alert to change.");
  await saveAlert(user.id, { kind, channel, on });
  return ok;
}

/** Turns off an alert's emails from the link in one, without logging in. */
export async function stopAlertEmails(link: StopLink): Promise<ActionResult> {
  const stop = readStopLink(link);
  if (!stop) return fail("invalid_input", "This link doesn't work.");
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, stop.userId));
  // The account was deleted, so nothing is sent to it anyway
  if (user)
    await saveAlert(user.id, { kind: stop.kind, channel: "email", on: false });
  return ok;
}

async function saveAlert(userId: string, { kind, channel, on }: AlertChange) {
  // Changed inside the database, so two quick clicks can't undo each other
  const { alerts } = userSettings;
  if (on)
    await db
      .update(userSettings)
      .set({ alerts: sql`${alerts} #- array[${kind}, ${channel}]::text[]` })
      .where(eq(userSettings.userId, userId));
  else
    await db
      .insert(userSettings)
      .values({ userId, alerts: { [kind]: { [channel]: false } } })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          alerts: sql`jsonb_set(${alerts}, array[${kind}]::text[], coalesce(${alerts} -> ${kind}::text, '{}'::jsonb) || jsonb_build_object(${channel}::text, false))`,
          updatedAt: new Date(),
        },
      });
}

const isHour = (hour: number) =>
  Number.isInteger(hour) && hour >= 0 && hour <= 23;

export async function setQuietHours(input: QuietHours): Promise<ActionResult> {
  const user = await signedInUser();
  const { on, from, until } = input;
  if (typeof on !== "boolean" || !isHour(from) || !isHour(until))
    return fail("invalid_input", "Choose a time from the list.");
  if (from === until)
    return fail("invalid_input", "Choose two different times.");
  const values = { quietHours: on, quietFrom: from, quietUntil: until };
  await db
    .insert(userSettings)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { ...values, updatedAt: new Date() },
    });
  return ok;
}

// ---------- browsers ----------

/**
 * Where browsers' push addresses live: Chrome, Edge and others on Google's,
 * then Firefox, Safari, and Edge on Windows. The server calls the saved
 * address, so any other is refused.
 */
const PUSH_HOSTS =
  /^(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)+notify\.windows\.com)$/;

export function isPushAddress(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 2000) return false;
  const url = URL.parse(endpoint);
  return (
    url?.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    PUSH_HOSTS.test(url.hostname)
  );
}

/** A browser's key: base64url of this many bytes. */
const isKey = (key: unknown, bytes: number) =>
  typeof key === "string" &&
  /^[\w-]+=*$/.test(key) &&
  Buffer.from(key, "base64url").length === bytes;

export type BrowserSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

/** Whether this browser gets the signed-in account's alerts. */
export async function isBrowserSubscribed(endpoint: string): Promise<boolean> {
  const user = await signedInUser();
  if (!isPushAddress(endpoint)) return false;
  const rows = await db
    .select({ endpoint: webPushSubscriptions.endpoint })
    .from(webPushSubscriptions)
    .where(
      and(
        eq(webPushSubscriptions.endpoint, endpoint),
        eq(webPushSubscriptions.userId, user.id),
      ),
    );
  return rows.length > 0;
}

/** This browser gets the signed-in account's alerts, and no one else's. */
export async function saveBrowserSubscription(
  input: BrowserSubscription,
): Promise<ActionResult> {
  const user = await signedInUser();
  const { endpoint, p256dh, auth } = input;
  if (!canPushToWeb())
    return fail("unavailable", "Browser alerts aren't available right now.");
  if (!isPushAddress(endpoint) || !isKey(p256dh, 65) || !isKey(auth, 16))
    return fail(
      "invalid_input",
      "Alerts don't work in this browser. Try another one.",
    );
  const values = {
    userId: user.id,
    sessionId: await signedInSessionId(),
    p256dh,
    auth,
  };
  await db
    .insert(webPushSubscriptions)
    .values({ endpoint, ...values })
    .onConflictDoUpdate({ target: webPushSubscriptions.endpoint, set: values });
  return ok;
}

export async function removeBrowserSubscription(
  endpoint: string,
): Promise<ActionResult> {
  const user = await signedInUser();
  if (typeof endpoint !== "string")
    return fail("invalid_input", "Alerts aren't on in this browser.");
  await db
    .delete(webPushSubscriptions)
    .where(
      and(
        eq(webPushSubscriptions.endpoint, endpoint),
        eq(webPushSubscriptions.userId, user.id),
      ),
    );
  return ok;
}
