import "server-only";
import { db } from "@web/db";
import { makerProfiles } from "@web/db/schema/makers";
import { orderPayments, orders } from "@web/db/schema/orders";
import type { ActionResult } from "@web/lib/data/types";
import {
  PAYOUT_SCHEDULES,
  type PayoutAccount,
  type PayoutSchedule,
  type Payouts,
  payoutsFromRow,
  readPayoutAccount,
  setPayoutSchedule,
} from "@web/lib/payouts";
import { and, eq, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import { buildStatements, type Statement } from "./statements";

export type PayoutSettings = Payouts & {
  /** The Maker's details are saved, so payouts can be set up. */
  hasDetails: boolean;
  kind: "individual" | "business" | null;
  uen: string | null;
  phone: string | null;
};

const myMaker = cache(async () => {
  const user = await signedInUser();
  const [maker] = await db
    .select({
      stripeAccountId: makerProfiles.stripeAccountId,
      payoutsStatus: makerProfiles.payoutsStatus,
      payoutsActionNeeded: makerProfiles.payoutsActionNeeded,
      displayName: makerProfiles.displayName,
      kind: makerProfiles.kind,
      uen: makerProfiles.uen,
      phone: makerProfiles.phone,
    })
    .from(makerProfiles)
    .where(eq(makerProfiles.userId, user.id));
  return maker;
});

export async function getPayoutSettings(): Promise<PayoutSettings> {
  const maker = await myMaker();
  return {
    ...payoutsFromRow(maker),
    hasDetails: !!maker?.displayName && !!maker.kind,
    kind: maker?.kind ?? null,
    uen: maker?.uen ?? null,
    phone: maker?.phone ?? null,
  };
}

/** The Maker's bank, next payout and schedule, read from Stripe. */
export async function getPayoutAccount(): Promise<ActionResult<PayoutAccount>> {
  const maker = await myMaker();
  if (!maker?.stripeAccountId)
    return fail("invalid_state", "Set up payouts first.");
  try {
    return { ok: true, data: await readPayoutAccount(maker.stripeAccountId) };
  } catch (error) {
    console.error("[payouts] couldn't read the account", error);
    return fail(
      "unavailable",
      "We couldn't reach Stripe for your bank details. Try again in a minute.",
    );
  }
}

/** How often Stripe pays the Maker's bank. */
export async function changePayoutSchedule(
  every: PayoutSchedule,
): Promise<ActionResult> {
  const maker = await myMaker();
  if (!PAYOUT_SCHEDULES.includes(every))
    return fail("invalid_input", "Choose how often you're paid.");
  if (!maker?.stripeAccountId || maker.payoutsStatus !== "active")
    return fail("invalid_state", "Finish setting up payouts first.");
  try {
    await setPayoutSchedule(maker.stripeAccountId, every);
    return ok;
  } catch (error) {
    console.error("[payouts] couldn't change the schedule", error);
    return fail(
      "unavailable",
      "We couldn't reach Stripe, so nothing changed. Try again in a minute.",
    );
  }
}

/** Every month the Maker was paid for a job, newest first. */
export async function listStatements(): Promise<Statement[]> {
  const user = await signedInUser();
  const rows = await db
    .select({
      orderId: orderPayments.orderId,
      title: orders.title,
      paidAt: orderPayments.paidAt,
      amountCents: orderPayments.amountCents,
      quoteCents: orderPayments.quoteCents,
      commissionCents: orderPayments.commissionCents,
      refundedCents: orderPayments.refundedCents,
      refundedAt: orderPayments.refundedAt,
      disputedAt: orderPayments.disputedAt,
      disputeReversedCents: orderPayments.disputeReversedCents,
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(
      and(
        eq(orderPayments.makerUserId, user.id),
        eq(orderPayments.status, "succeeded"),
        isNotNull(orderPayments.paidAt),
      ),
    );
  return buildStatements(
    rows.flatMap(({ paidAt, ...row }) => (paidAt ? [{ ...row, paidAt }] : [])),
  );
}

export async function getStatement(
  month: string,
): Promise<(Statement & { makerName: string }) | null> {
  const [statements, maker, user] = await Promise.all([
    listStatements(),
    myMaker(),
    signedInUser(),
  ]);
  const statement = statements.find((s) => s.month === month);
  return statement
    ? { ...statement, makerName: maker?.displayName ?? user.name }
    : null;
}
