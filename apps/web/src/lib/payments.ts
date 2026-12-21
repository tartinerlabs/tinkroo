/**
 * Customer payments through Stripe: one destination charge per order and Maker.
 *
 * Tinkroo charges the customer on the platform account. `transfer_data.destination`
 * sends the charge to the Maker's connected account and `application_fee_amount`
 * keeps Tinkroo's service fee (paid by the customer) plus its commission on the
 * Maker's total. Stripe's fees come out of Tinkroo's balance. There is no
 * `on_behalf_of`, and no other charge type.
 *
 * - Amounts come from the database, never from the client.
 * - Every create call has an idempotency key.
 * - A payment is only marked paid from Stripe's own copy of the PaymentIntent
 *   (webhook, or a re-read straight after the customer pays), never from the client.
 * - Refunds reverse the transfer, so the Maker's share comes back from the Maker.
 */

import { db } from "@web/db";
import { makerProfiles } from "@web/db/schema/makers";
import {
  orderChatMessages,
  orderChats,
  orderPayments,
  orders,
} from "@web/db/schema/orders";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import type { PaymentMethod } from "@web/lib/data/types";
import { getStripe } from "@web/lib/stripe";
import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type Stripe from "stripe";

type PaymentRow = typeof orderPayments.$inferSelect;

/** Disputes Stripe hasn't decided yet. */
const OPEN_DISPUTES = [
  "needs_response",
  "under_review",
  "warning_needs_response",
  "warning_under_review",
];

/**
 * Whether the user, as customer or Maker, has money still moving on an
 * order: a payment going through, a paid order not yet collected, a refund
 * not finished, or an open dispute. Accounts with any of these can't be
 * deleted, or the records needed to settle them would go with it.
 *
 * Payments still awaiting payment are re-read from Stripe first, so one paid
 * moments ago, before its webhook arrived, counts too. Throws if Stripe can't
 * be reached, which refuses the deletion.
 */
export async function hasUnsettledPayments(userId: string): Promise<boolean> {
  const mine = or(
    eq(orders.customerUserId, userId),
    eq(orderPayments.makerUserId, userId),
  );
  const waiting = await db
    .select({ intentId: orderPayments.stripePaymentIntentId })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(
      and(
        mine,
        eq(orderPayments.status, "requires_payment"),
        isNotNull(orderPayments.stripePaymentIntentId),
      ),
    );
  for (const { intentId } of waiting) if (intentId) await syncPayment(intentId);

  const [row] = await db
    .select({ id: orderPayments.id })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(
      and(
        mine,
        or(
          eq(orderPayments.status, "processing"),
          and(
            eq(orderPayments.status, "succeeded"),
            isNull(orderPayments.refundStatus),
            inArray(orders.status, ["accepted", "printing", "ready"]),
          ),
          inArray(orderPayments.refundStatus, ["due", "pending", "failed"]),
          inArray(orderPayments.disputeStatus, OPEN_DISPUTES),
        ),
      ),
    )
    .limit(1);
  return !!row;
}

export type StartedPayment =
  | { kind: "pay"; clientSecret: string; publishableKey: string }
  | { kind: "processing" }
  | { kind: "paid" };

/**
 * The PaymentIntent for this order's current Maker, made once per acceptance
 * and reused while the customer hasn't paid.
 */
export async function preparePayment(input: {
  orderId: string;
  makerUserId: string;
  acceptedAt: Date;
  quoteCents: number;
  serviceFeeCents: number;
}): Promise<StartedPayment> {
  const { orderId, makerUserId, quoteCents, serviceFeeCents } = input;
  const amountCents = quoteCents + serviceFeeCents;
  const commissionCents = Math.round(
    (quoteCents * MAKER_COMMISSION_PERCENT) / 100,
  );

  const [maker] = await db
    .select({
      stripeAccountId: makerProfiles.stripeAccountId,
      payoutsStatus: makerProfiles.payoutsStatus,
    })
    .from(makerProfiles)
    .where(eq(makerProfiles.userId, makerUserId));
  if (!maker?.stripeAccountId || maker.payoutsStatus !== "active")
    throw new PaymentError(
      "This Maker can't take payments right now. Try again later.",
    );

  const open = await db
    .select()
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        eq(orderPayments.makerUserId, makerUserId),
        inArray(orderPayments.status, [
          "requires_payment",
          "processing",
          "failed",
        ]),
      ),
    );
  const stripe = getStripe();
  for (const row of open) {
    if (!row.stripePaymentIntentId || row.amountCents !== amountCents) continue;
    const intent = await stripe.paymentIntents.retrieve(
      row.stripePaymentIntentId,
    );
    if (intent.status === "succeeded") {
      await syncPayment(intent.id);
      return { kind: "paid" };
    }
    if (intent.status === "processing") return { kind: "processing" };
    if (intent.status !== "canceled" && intent.client_secret)
      return {
        kind: "pay",
        clientSecret: intent.client_secret,
        publishableKey: process.env
          .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string,
      };
  }

  // Same acceptance and amount give the same key, so a retry or a second tab
  // gets the same PaymentIntent back from Stripe
  const intent = await stripe.paymentIntents.create(
    {
      amount: amountCents,
      currency: "sgd",
      // Cards, with Apple Pay and Google Pay on top
      allowed_payment_method_types: ["card"],
      transfer_data: { destination: maker.stripeAccountId },
      application_fee_amount: serviceFeeCents + commissionCents,
      description: `Tinkroo order ${orderId}`,
      statement_descriptor_suffix: orderId,
      metadata: { orderId, makerUserId },
    },
    {
      idempotencyKey: `order-payment:${orderId}:${makerUserId}:${input.acceptedAt.getTime()}:${amountCents}`,
    },
  );
  await db
    .insert(orderPayments)
    .values({
      orderId,
      makerUserId,
      stripeAccountId: maker.stripeAccountId,
      stripePaymentIntentId: intent.id,
      amountCents,
      serviceFeeCents,
      quoteCents,
    })
    .onConflictDoNothing({ target: orderPayments.stripePaymentIntentId });
  if (!intent.client_secret)
    throw new Error(`PaymentIntent ${intent.id} has no client secret`);
  return {
    kind: "pay",
    clientSecret: intent.client_secret,
    publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string,
  };
}

/** A message the customer can act on, as opposed to a bug. */
export class PaymentError extends Error {}

/** The PaymentIntent the customer opened most recently for this order. */
export async function latestPaymentIntentId(orderId: string) {
  const [row] = await db
    .select({ id: orderPayments.stripePaymentIntentId })
    .from(orderPayments)
    .where(eq(orderPayments.orderId, orderId))
    .orderBy(desc(orderPayments.createdAt))
    .limit(1);
  return row?.id ?? null;
}

const STATUS: Partial<
  Record<Stripe.PaymentIntent.Status, PaymentRow["status"]>
> = {
  requires_payment_method: "requires_payment",
  requires_confirmation: "requires_payment",
  requires_action: "requires_payment",
  processing: "processing",
  succeeded: "succeeded",
  canceled: "canceled",
};

const METHOD_LABEL: Record<PaymentMethod, string> = {
  apple_pay: "Apple Pay",
  google_pay: "Google Pay",
  card: "card",
};

/**
 * Copies Stripe's PaymentIntent onto its payment row. Safe to run any number
 * of times, in any order: from the webhook and straight after the customer pays.
 * A payment that lands after the order moved on (cancelled, released, another
 * Maker) is refunded in full.
 */
export async function syncPayment(paymentIntentId: string) {
  const stripe = getStripe();
  const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {
    expand: ["latest_charge"],
  });
  const [row] = await db
    .select()
    .from(orderPayments)
    .where(eq(orderPayments.stripePaymentIntentId, intent.id));
  // Production and local share one Stripe sandbox
  if (!row) return false;

  let status = STATUS[intent.status] ?? row.status;
  if (intent.status === "requires_payment_method" && intent.last_payment_error)
    status = "failed";
  if (status !== "succeeded") {
    if (row.status !== "succeeded" && row.status !== status)
      await db
        .update(orderPayments)
        .set({ status })
        .where(eq(orderPayments.id, row.id));
    return true;
  }
  if (row.status === "succeeded") return true;

  const charge =
    typeof intent.latest_charge === "object" ? intent.latest_charge : null;
  const wallet = charge?.payment_method_details?.card?.wallet?.type;
  const method: PaymentMethod =
    wallet === "apple_pay"
      ? "apple_pay"
      : wallet === "google_pay"
        ? "google_pay"
        : "card";
  const paidAt = new Date((charge?.created ?? intent.created) * 1000);

  const refund = await db.transaction(async (tx) => {
    const [order] = await tx
      .select({
        status: orders.status,
        makerUserId: orders.makerUserId,
      })
      .from(orders)
      .where(eq(orders.id, row.orderId))
      .for("update");
    const stillWanted =
      order?.status === "accepted" && order.makerUserId === row.makerUserId;
    // A payment that already succeeded for this order, Maker and acceptance
    // (two tabs, both paid): keep the first, refund this one
    const [already] = await tx
      .select({ id: orderPayments.id })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, row.orderId),
          eq(orderPayments.status, "succeeded"),
          isNull(orderPayments.refundStatus),
        ),
      );
    const keep = stillWanted && !already;
    const moved = await tx
      .update(orderPayments)
      .set({
        status: "succeeded",
        method,
        paidAt,
        receiptNumber: receiptNumber(paidAt, row.orderId),
        refundStatus: keep ? null : "due",
      })
      .where(
        and(
          eq(orderPayments.id, row.id),
          inArray(orderPayments.status, [
            "requires_payment",
            "processing",
            "failed",
            "canceled",
          ]),
        ),
      )
      .returning({ id: orderPayments.id });
    if (moved.length === 0) return false;
    if (!keep) return true;
    await tx
      .update(orders)
      .set({ updatedAt: paidAt })
      .where(eq(orders.id, row.orderId));
    const [chat] = await tx
      .select({ orderId: orderChats.orderId })
      .from(orderChats)
      .where(
        and(
          eq(orderChats.orderId, row.orderId),
          eq(orderChats.makerUserId, row.makerUserId),
        ),
      );
    if (chat)
      await tx.insert(orderChatMessages).values({
        orderId: row.orderId,
        makerUserId: row.makerUserId,
        text: `Paid with ${METHOD_LABEL[method]} · ${stamp(paidAt)}`,
        createdAt: paidAt,
      });
    return false;
  });
  if (refund) await issueRefunds(row.orderId);
  return true;
}

/** "R-20261215-1042" */
const receiptNumber = (at: Date, orderId: string) =>
  `R-${at.toISOString().slice(0, 10).replaceAll("-", "")}-${orderId.replace(/^TK-/, "")}`;

/** "Fri 18 Dec 3:05 pm", in Singapore time. */
const stamp = (at: Date) =>
  new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Singapore",
  })
    .format(at)
    .replace(",", "");

/**
 * Stops PaymentIntents the customer hasn't paid yet, so they can't pay an
 * order that was cancelled, released or declined. One already paid is
 * synced (and refunded) instead.
 */
export async function cancelOpenPayments(orderId: string) {
  const open = await db
    .select()
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        inArray(orderPayments.status, ["requires_payment", "failed"]),
      ),
    );
  const stripe = getStripe();
  for (const row of open) {
    if (!row.stripePaymentIntentId) continue;
    try {
      await stripe.paymentIntents.cancel(row.stripePaymentIntentId, {
        cancellation_reason: "abandoned",
      });
      await db
        .update(orderPayments)
        .set({ status: "canceled" })
        .where(eq(orderPayments.id, row.id));
    } catch (error) {
      // Paid or processing in the meantime: the sync refunds it if needed
      console.warn(
        `[stripe] couldn't cancel ${row.stripePaymentIntentId}`,
        error,
      );
      await syncPayment(row.stripePaymentIntentId).catch(() => undefined);
    }
  }
}

/**
 * Refunds every payment of this order marked `due`, in full. The transfer to
 * the Maker is reversed and Tinkroo's fee is returned with it, so the
 * customer gets everything back and the Maker keeps nothing. Failures stay
 * `due` and are tried again on the next call.
 */
export async function issueRefunds(orderId: string) {
  const due = await db
    .select()
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        eq(orderPayments.status, "succeeded"),
        inArray(orderPayments.refundStatus, ["due", "failed"]),
      ),
    );
  const stripe = getStripe();
  for (const row of due) {
    if (!row.stripePaymentIntentId) continue;
    try {
      const refund = await stripe.refunds.create(
        {
          payment_intent: row.stripePaymentIntentId,
          reverse_transfer: true,
          refund_application_fee: true,
          metadata: { orderId, paymentId: row.id },
        },
        // A new key after a failed refund, so the retry is a new refund
        {
          idempotencyKey: `order-refund:${row.id}:${row.stripeRefundId ?? "first"}`,
        },
      );
      await applyRefund(refund);
    } catch (error) {
      console.error(`[stripe] refund for payment ${row.id} failed`, error);
    }
  }
}

/** Copies a refund's state onto its payment. From the webhook and after creating it. */
export async function applyRefund(refund: Stripe.Refund) {
  const intentId =
    typeof refund.payment_intent === "string"
      ? refund.payment_intent
      : refund.payment_intent?.id;
  if (!intentId) return false;
  const status =
    refund.status === "succeeded"
      ? "succeeded"
      : refund.status === "failed" || refund.status === "canceled"
        ? "failed"
        : "pending";
  const updated = await db
    .update(orderPayments)
    .set({
      stripeRefundId: refund.id,
      refundStatus: status,
      refundedCents: status === "succeeded" ? refund.amount : 0,
      refundedAt:
        status === "succeeded" ? new Date(refund.created * 1000) : null,
    })
    .where(eq(orderPayments.stripePaymentIntentId, intentId))
    .returning({ id: orderPayments.id });
  return updated.length > 0;
}

/**
 * A customer disputed a payment with their bank. Stripe takes the disputed
 * amount from Tinkroo's balance straight away; we record it, and if the
 * dispute is lost we take the Maker's share back by reversing the transfer
 * (Stripe doesn't do this for destination charges).
 *
 * The Maker's share comes from Stripe's charge, not our database, so this
 * still works after the customer's account and orders are deleted.
 */
export async function applyDispute(dispute: Stripe.Dispute) {
  const intentId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id;
  if (!intentId) return false;
  const updated = await db
    .update(orderPayments)
    .set({
      disputeStatus: dispute.status,
      disputedAt: new Date(dispute.created * 1000),
    })
    .where(eq(orderPayments.stripePaymentIntentId, intentId))
    .returning({ id: orderPayments.id });
  if (dispute.status !== "lost") return updated.length > 0;

  const stripe = getStripe();
  const chargeId =
    typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
  const charge = await stripe.charges.retrieve(chargeId, {
    expand: ["transfer"],
  });
  const transfer = typeof charge.transfer === "object" ? charge.transfer : null;
  // Not a Tinkroo destination charge, or the transfer is already reversed
  // (for example by an earlier refund)
  if (!transfer || transfer.amount_reversed >= transfer.amount) return true;
  // Already reversed for this dispute. Checked before working out the amount,
  // which shrinks after the first reversal and would then clash with the
  // idempotency key on a redelivery.
  const reversals = await stripe.transfers.listReversals(transfer.id, {
    limit: 100,
  });
  if (reversals.data.some((r) => r.metadata?.disputeId === dispute.id))
    return true;
  // The Maker's share of the disputed amount; Tinkroo covers its own fee
  const makerShare = charge.amount - (charge.application_fee_amount ?? 0);
  const amount = Math.min(
    Math.round((dispute.amount * makerShare) / charge.amount),
    transfer.amount - transfer.amount_reversed,
  );
  if (amount <= 0) return true;
  await stripe.transfers.createReversal(
    transfer.id,
    { amount, metadata: { disputeId: dispute.id, paymentIntentId: intentId } },
    { idempotencyKey: `dispute-reversal:${dispute.id}` },
  );
  return true;
}
