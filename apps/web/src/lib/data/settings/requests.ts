import "server-only";
import { db } from "@web/db";
import { makerProfiles } from "@web/db/schema/makers";
import { eq } from "drizzle-orm";
import { io } from "next/cache";
import { cache } from "react";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import type { ActionResult } from "../types";
import { breakUntil } from "./break-until";
import {
  type BreakLength,
  CUSTOMER_KM,
  FIRST_MESSAGE_MAX,
  JOB_LIMITS,
  MOST_PIECES,
  SMALLEST_ORDER_CENTS,
  USUAL_DAYS,
} from "./choices";

/** What a Maker chose in Print requests. Null means no limit or preference. */
export type RequestSettings = {
  acceptingJobs: boolean;
  /** The start of the day requests come in again (ISO). Null when not on a break. */
  breakUntil: string | null;
  maxJobs: number | null;
  requestMaxKm: number | null;
  requestMinCents: number | null;
  requestMaxPieces: number | null;
  /** Posted in the chat when they accept. Empty for none. */
  firstMessage: string;
  usualDays: number | null;
};

export type RequestSettingsChanges = Partial<
  Omit<RequestSettings, "acceptingJobs" | "breakUntil">
>;

export const requestSettingsRow = cache(async (userId: string) => {
  const [row] = await db
    .select({
      acceptingJobs: makerProfiles.acceptingJobs,
      breakUntil: makerProfiles.breakUntil,
      maxJobs: makerProfiles.maxJobs,
      requestMaxKm: makerProfiles.requestMaxKm,
      requestMinCents: makerProfiles.requestMinCents,
      requestMaxPieces: makerProfiles.requestMaxPieces,
      firstMessage: makerProfiles.firstMessage,
      usualDays: makerProfiles.usualDays,
    })
    .from(makerProfiles)
    .where(eq(makerProfiles.userId, userId));
  return row;
});

/** Null for an account that hasn't started its Maker setup. */
export async function getRequestSettings(): Promise<RequestSettings | null> {
  const user = await signedInUser();
  const row = await requestSettingsRow(user.id);
  if (!row) return null;
  // A break that has ended reads the clock
  await io();
  return {
    ...row,
    breakUntil:
      row.breakUntil && row.breakUntil > new Date()
        ? row.breakUntil.toISOString()
        : null,
    firstMessage: row.firstMessage ?? "",
  };
}

async function save(
  set: Partial<typeof makerProfiles.$inferInsert>,
): Promise<ActionResult> {
  const user = await signedInUser();
  const saved = await db
    .update(makerProfiles)
    .set(set)
    .where(eq(makerProfiles.userId, user.id))
    .returning({ userId: makerProfiles.userId });
  return saved.length > 0
    ? ok
    : fail("invalid_state", "Finish your Maker setup first.");
}

export async function updateRequestSettings(
  changes: RequestSettingsChanges,
): Promise<ActionResult> {
  const { maxJobs, requestMaxKm, requestMinCents, requestMaxPieces } = changes;
  const { firstMessage, usualDays } = changes;
  const isChoice = (value: number | null | undefined, choices: number[]) =>
    value === undefined || value === null || choices.includes(value);
  if (
    !isChoice(maxJobs, JOB_LIMITS) ||
    !isChoice(requestMaxKm, CUSTOMER_KM) ||
    !isChoice(requestMinCents, SMALLEST_ORDER_CENTS) ||
    !isChoice(requestMaxPieces, MOST_PIECES) ||
    !isChoice(usualDays, USUAL_DAYS)
  )
    return fail("invalid_input", "Pick one of the choices on offer.");
  const message = firstMessage?.trim();
  if (message && message.length > FIRST_MESSAGE_MAX)
    return fail(
      "invalid_input",
      `Keep the message to ${FIRST_MESSAGE_MAX} characters.`,
    );
  return save({
    maxJobs,
    requestMaxKm,
    requestMinCents,
    requestMaxPieces,
    usualDays,
    firstMessage: message === undefined ? undefined : message || null,
    updatedAt: new Date(),
  });
}

/** Hides the Maker from new requests for a while, or ends the break with null. */
export async function setBreak(
  length: BreakLength | null,
): Promise<ActionResult> {
  if (length !== null && !["tomorrow", "week", "fortnight"].includes(length))
    return fail("invalid_input", "Pick one of the choices on offer.");
  return save({ breakUntil: length && breakUntil(length, new Date()) });
}
