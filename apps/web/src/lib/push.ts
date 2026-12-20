import "server-only";
import { db } from "@web/db";
import { pushTokens } from "@web/db/schema/notifications";
import { inArray } from "drizzle-orm";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { after } from "next/server";

const expo = new Expo();

export type Push = {
  title: string;
  body: string;
  /** The app screen a tap opens, e.g. "/orders/TK-1041". */
  url: string;
};

/**
 * Sends a push notification to every phone these people use the app on,
 * once the response has gone out: a slow or failed push never holds up or
 * breaks the action that caused it. Best effort, not retried.
 */
export function notify(userIds: (string | null | undefined)[], push: Push) {
  const ids = [...new Set(userIds.filter((id) => !!id))] as string[];
  if (ids.length === 0) return;
  after(() =>
    send(ids, push).catch((error) =>
      console.error("[push] couldn't send", { title: push.title }, error),
    ),
  );
}

async function send(userIds: string[], push: Push) {
  const rows = await db
    .select({ token: pushTokens.token })
    .from(pushTokens)
    .where(inArray(pushTokens.userId, userIds));
  const messages: ExpoPushMessage[] = rows.map(({ token }) => ({
    to: token,
    title: push.title,
    body: push.body,
    data: { url: push.url },
    sound: "default",
  }));
  for (const chunk of expo.chunkPushNotifications(messages)) {
    const tickets = await expo.sendPushNotificationsAsync(chunk);
    // The app was deleted or notifications turned off: stop sending there.
    const gone = tickets.flatMap((ticket, i) =>
      ticket.status === "error" &&
      ticket.details?.error === "DeviceNotRegistered"
        ? [chunk[i].to as string]
        : [],
    );
    if (gone.length > 0)
      await db.delete(pushTokens).where(inArray(pushTokens.token, gone));
  }
}
