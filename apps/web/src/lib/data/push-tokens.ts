import "server-only";
import { db as postgres } from "@web/db";
import { pushTokens } from "@web/db/schema/notifications";
import { and, eq } from "drizzle-orm";
import { ok } from "./result";
import { signedInSessionId, signedInUser } from "./session";
import type { ActionResult } from "./types";

/** This phone gets push notifications for the signed-in account. */
export async function registerPushToken(
  token: string,
  hasQuietChannel = false,
): Promise<ActionResult> {
  const user = await signedInUser();
  const values = {
    userId: user.id,
    sessionId: await signedInSessionId(),
    hasQuietChannel,
  };
  await postgres
    .insert(pushTokens)
    .values({ token, ...values })
    .onConflictDoUpdate({ target: pushTokens.token, set: values });
  return ok;
}

/** This phone stops getting them, e.g. on logging out. */
export async function unregisterPushToken(
  token: string,
): Promise<ActionResult> {
  const user = await signedInUser();
  await postgres
    .delete(pushTokens)
    .where(and(eq(pushTokens.token, token), eq(pushTokens.userId, user.id)));
  return ok;
}
