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
 * - Saved cards live on a Stripe customer, one per account, made on first need.
 *   They are only ever charged while the customer is paying, never on our own.
 */

import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import {
  orderChatMessages,
  orderChats,
  orderPayments,
  orders,
} from "@web/db/schema/orders";
import { userSettings } from "@web/db/schema/settings";
import { commissionOn } from "@web/lib/data/pricing";
import type { PaymentMethod } from "@web/lib/data/types";
import { notify } from "@web/lib/push";
import { getStripe } from "@web/lib/stripe";
// biome-ignore lint/suspicious/noImportCycles: on purpose, the workflow calls issueRefunds
import { refundOrder } from "@web/workflows/refund-order";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { Data, Effect } from "effect";
import { after } from "next/server";
import type Stripe from "stripe";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";

type PaymentRow = typeof orderPayments.$inferSelect;

/** Paid, and not on its way back to the customer. */
export const PAID_AND_KEPT = and(
  eq(orderPayments.status, "succeeded"),
  isNull(orderPayments.refundStatus),
);

/** Could still be paid. */
export const STILL_OPEN = inArray(orderPayments.status, [
  "requires_payment",
  "processing",
  "failed",
]);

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
            PAID_AND_KEPT,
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

/** Lets Stripe's payment form offer this customer's saved cards. */
export type SavedCardsSession = {
  customerId: string;
  /** Works once, for this customer only. */
  customerSessionClientSecret: string;
};

export type StartedPayment =
  | {
      kind: "pay";
      clientSecret: string;
      publishableKey: string;
      /** Unset when saved cards can't be offered; paying still works. */
      savedCards?: SavedCardsSession;
    }
  | { kind: "processing" }
  | { kind: "paid" };

/** The commission in a PaymentIntent's fee: a rate change never alters it. */
const commissionIn = (intent: Stripe.PaymentIntent, serviceFeeCents: number) =>
  Math.max(0, (intent.application_fee_amount ?? 0) - serviceFeeCents);

/**
 * The PaymentIntent for this order's current Maker, made once per acceptance
 * and reused while the customer hasn't paid.
 */
export async function preparePayment(input: {
  orderId: string;
  customerUserId: string;
  makerUserId: string;
  acceptedAt: Date;
  quoteCents: number;
  serviceFeeCents: number;
}): Promise<StartedPayment> {
  const { orderId, makerUserId, quoteCents, serviceFeeCents } = input;
  const amountCents = quoteCents + serviceFeeCents;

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
        STILL_OPEN,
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
        savedCards: await offerSavedCards(intent, input.customerUserId),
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
      application_fee_amount: serviceFeeCents + commissionOn(quoteCents),
      description: `Tinkroo order ${orderId}`,
      // Stripe emails the receipt here, in live mode only
      receipt_email: await emailOf(input.customerUserId),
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
      commissionCents: commissionIn(intent, serviceFeeCents),
      quoteCents,
    })
    .onConflictDoNothing({ target: orderPayments.stripePaymentIntentId });
  if (!intent.client_secret)
    throw new Error(`PaymentIntent ${intent.id} has no client secret`);
  return {
    kind: "pay",
    clientSecret: intent.client_secret,
    publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string,
    savedCards: await offerSavedCards(intent, input.customerUserId),
  };
}

/**
 * The account's Stripe customer, made on first use. Two requests at once get
 * the same customer from Stripe, and only the first save is kept.
 */
export async function ensureStripeCustomer(userId: string): Promise<string> {
  const saved = await stripeCustomerId(userId);
  if (saved) return saved;
  const customer = await getStripe().customers.create(
    // Stripe only emails about refunds when the customer has an address
    { email: await emailOf(userId), metadata: { tinkroo_user_id: userId } },
    { idempotencyKey: `customer:${userId}` },
  );
  await db
    .insert(userSettings)
    .values({ userId, stripeCustomerId: customer.id })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { stripeCustomerId: customer.id },
      setWhere: isNull(userSettings.stripeCustomerId),
    });
  const id = await stripeCustomerId(userId);
  if (!id) throw new Error(`Couldn't save Stripe customer ${customer.id}`);
  return id;
}

async function emailOf(userId: string) {
  const [user] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return user?.email;
}

/** The account's Stripe customer, or null if it never needed one. */
export async function stripeCustomerId(userId: string) {
  const [row] = await db
    .select({ id: userSettings.stripeCustomerId })
    .from(userSettings)
    .where(eq(userSettings.userId, userId));
  return row?.id ?? null;
}

/**
 * Ties an unpaid PaymentIntent to the account's Stripe customer, so the form
 * shows their saved cards and an unticked box to save a new one. Done after
 * the PaymentIntent exists, so older ones without a customer get it too, and
 * a failure here only hides saved cards: it never stops someone paying.
 */
async function offerSavedCards(
  intent: Stripe.PaymentIntent,
  userId: string,
): Promise<SavedCardsSession | undefined> {
  try {
    const stripe = getStripe();
    const customerId = await ensureStripeCustomer(userId);
    if (intent.customer !== customerId)
      await stripe.paymentIntents.update(intent.id, { customer: customerId });
    const features = {
      payment_method_redisplay: "enabled" as const,
      // Every card on the customer was saved by choice, here or in Settings
      payment_method_allow_redisplay_filters: [
        "always" as const,
        "limited" as const,
        "unspecified" as const,
      ],
      payment_method_save: "enabled" as const,
    };
    const session = await stripe.customerSessions.create({
      customer: customerId,
      components: {
        payment_element: {
          enabled: true,
          features: {
            ...features,
            payment_method_redisplay_limit: 10,
            payment_method_save_usage: "on_session",
          },
        },
        // The phone app's PaymentSheet
        mobile_payment_element: {
          enabled: true,
          features,
        },
      },
    });
    return {
      customerId,
      customerSessionClientSecret: session.client_secret,
    };
  } catch (error) {
    console.error(`[stripe] couldn't offer saved cards`, error);
    return undefined;
  }
}

/**
 * Deletes the account's Stripe customer and its saved cards, as the account is
 * deleted. Never throws: if Stripe is down, the customer left behind is logged
 * so it can be deleted by hand.
 */
export async function deleteStripeCustomer(userId: string) {
  let customerId: string | null = null;
  try {
    customerId = await stripeCustomerId(userId);
    if (customerId) await getStripe().customers.del(customerId);
  } catch (error) {
    console.error(
      `[stripe] couldn't delete customer ${customerId} of a deleted account`,
      error,
    );
  }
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
        // Someone may have saved it as paid since we read it
        .where(
          and(
            eq(orderPayments.id, row.id),
            ne(orderPayments.status, "succeeded"),
          ),
        );
    return true;
  }
  if (row.status === "succeeded") {
    // Whoever saved it as paid may have stopped before the refund
    if (row.refundStatus === "due") await settleRefunds(row.orderId);
    return true;
  }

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

  // Set only by the one call that marks the payment paid
  let paidTitle: string | undefined;
  const refund = await db.transaction(async (tx) => {
    const [order] = await tx
      .select({
        status: orders.status,
        makerUserId: orders.makerUserId,
        title: orders.title,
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
      .where(and(eq(orderPayments.orderId, row.orderId), PAID_AND_KEPT));
    const keep = stillWanted && !already;
    const moved = await tx
      .update(orderPayments)
      .set({
        status: "succeeded",
        commissionCents: commissionIn(intent, row.serviceFeeCents),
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
    paidTitle = order.title;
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
  if (refund) await settleRefunds(row.orderId);
  if (paidTitle)
    notify([row.makerUserId], {
      kind: "customerPaid",
      title: `Start the print · ${paidTitle}`,
      body: "The customer paid for the order.",
      url: `/jobs/${row.orderId}`,
    });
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
export async function cancelOpenPayments(
  orderId: string,
  /** Only this Maker's: the order may already be with the next one. */
  makerUserId?: string,
) {
  const open = await db
    .select()
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        makerUserId ? eq(orderPayments.makerUserId, makerUserId) : undefined,
        inArray(orderPayments.status, ["requires_payment", "failed"]),
      ),
    );
  const stripe = getStripe();
  const cancelPayment = (row: PaymentRow, intentId: string) =>
    Effect.gen(function* () {
      yield* cancelStep(() =>
        stripe.paymentIntents.cancel(intentId, {
          cancellation_reason: "abandoned",
        }),
      );
      yield* cancelStep(() =>
        db
          .update(orderPayments)
          .set({ status: "canceled" })
          .where(eq(orderPayments.id, row.id)),
      );
    }).pipe(
      // Paid or processing in the meantime: the sync refunds it if needed
      Effect.catchTag("CancelFailed", ({ cause }) => {
        console.warn(`[stripe] couldn't cancel ${intentId}`, cause);
        return Effect.ignore(cancelStep(() => syncPayment(intentId)));
      }),
    );
  // One at a time. `never`: a failure nobody handles is a type error
  const cancelAll: Effect.Effect<void, never> = Effect.forEach(
    open,
    (row) =>
      row.stripePaymentIntentId
        ? cancelPayment(row, row.stripePaymentIntentId)
        : Effect.void,
    { discard: true },
  );
  await Effect.runPromise(cancelAll);
}

/** Stripe refused, or our own row wasn't saved. `cause` is the first error. */
class CancelFailed extends Data.TaggedError("CancelFailed")<{
  cause: unknown;
}> {}

const cancelStep = <A>(run: () => PromiseLike<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new CancelFailed({ cause }),
  });

/** Payments of this order whose money still has to go back to the customer. */
export const refundsDue = (orderId: string) =>
  db
    .select()
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        eq(orderPayments.status, "succeeded"),
        inArray(orderPayments.refundStatus, ["due", "failed"]),
      ),
    );

/**
 * Refunds what is due on this order now, with a workflow behind it that tries
 * again. Call it after each commit that marks a refund as due. Never throws
 * because of Stripe or the workflow.
 */
export async function settleRefunds(orderId: string) {
  if ((await refundsDue(orderId)).length === 0) return;
  // Asked for first, but nobody waits for it
  const started = refundLater(orderId).catch((error) =>
    console.error("[stripe] couldn't start refunds", { orderId }, error),
  );
  after(() => started);
  await issueRefunds(orderId);
}

/** Starts the order's refund workflow, unless it is running. */
export async function refundLater(orderId: string) {
  try {
    await start(refundOrder, [orderId], {
      hook: { token: `refund-order:${orderId}` },
    });
  } catch (error) {
    if (!HookConflictError.is(error)) throw error;
  }
}

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * Starts refund workflows for these orders where one is due and none ran.
 * Not in the first minutes, while it is being made. Not after 25 days: by then
 * support knows, and emailRefundStuck only remembers that for 30.
 */
export async function resumeRefunds(orderIds: string[]) {
  const now = Date.now();
  const due = await db
    .selectDistinct({ orderId: orderPayments.orderId })
    .from(orderPayments)
    .where(
      and(
        inArray(orderPayments.orderId, orderIds),
        eq(orderPayments.status, "succeeded"),
        inArray(orderPayments.refundStatus, ["due", "failed"]),
        lt(orderPayments.updatedAt, new Date(now - 10 * MINUTE_MS)),
        gt(orderPayments.updatedAt, new Date(now - 25 * DAY_MS)),
      ),
    );
  await Promise.all(due.map(({ orderId }) => refundLater(orderId)));
}

/**
 * Refunds every payment of this order marked `due`: all that is left of each,
 * if part was refunded by hand. The transfer to the Maker is reversed and
 * Tinkroo's fee is returned with it, so the customer gets everything back and
 * the Maker keeps nothing. Returns how many are still due, to try again.
 *
 * Safe by several at once. The same try has the same key, so it is the same
 * refund. Without an amount, Stripe never refunds more than what is left.
 */
export async function issueRefunds(orderId: string): Promise<number> {
  let left = 0;
  for (const row of await refundsDue(orderId)) {
    if (!row.stripePaymentIntentId) continue;
    try {
      await refundRest(row, row.stripePaymentIntentId);
      const now = await syncRefunds(row.stripePaymentIntentId);
      if (now?.isDue) left++;
    } catch (error) {
      left++;
      console.error(`[stripe] refund for payment ${row.id} failed`, error);
    }
  }
  return left;
}

/**
 * Someone may be waiting, and the refund workflow tries again. A refund whose
 * reply was lost is found by its key, or in Stripe's list.
 */
const REFUND_REQUEST = { timeout: 8000, maxNetworkRetries: 1 };

/** After this many failed refunds a new one won't help: a person must look. */
const MAX_FAILED_REFUNDS = 3;

async function refundRest(row: PaymentRow, paymentIntentId: string) {
  let lastRefundId = row.stripeRefundId;
  if (row.refundStatus === "failed") {
    // A new one may have been made since, which we haven't heard of
    const now = await syncRefunds(paymentIntentId);
    if (!now?.isDue || now.failures >= MAX_FAILED_REFUNDS) return;
    lastRefundId = now.lastRefundId;
  }
  try {
    await getStripe().refunds.create(
      {
        payment_intent: paymentIntentId,
        reverse_transfer: true,
        refund_application_fee: true,
        metadata: { orderId: row.orderId, paymentId: row.id },
      },
      {
        ...REFUND_REQUEST,
        // A new key after a failed refund, so the retry is a new refund
        idempotencyKey: `order-refund:${row.id}:${lastRefundId ?? "first"}`,
      },
    );
  } catch (error) {
    // Refunded before, and Stripe has forgotten the key: the list has it
    const { code } = error as Partial<Stripe.errors.StripeError>;
    if (code !== "charge_already_refunded") throw error;
  }
}

/**
 * Copies the state of a payment's refunds from Stripe's list of them, so it
 * can run any number of times, in any order. Only refunds that add up to the
 * whole payment count as its refund: with less, the order is still paid and
 * only the amount is saved. A full refund made by hand that fails is not made
 * again while the order stands. Null when the payment isn't ours.
 */
export async function syncRefunds(paymentIntentId: string) {
  // Reads can end out of order. One that ends after another saved is old, so
  // it reads again instead of saving
  for (let read = 0; read < MAX_REFUND_READS; read++) {
    const result = await syncRefundsOnce(paymentIntentId);
    if (result !== "changed") return result;
  }
  throw new Error(`Refunds of ${paymentIntentId} keep changing.`);
}

const MAX_REFUND_READS = 5;

async function syncRefundsOnce(paymentIntentId: string) {
  const [found] = await db
    // Postgres changes xmin at every update of the row
    .select({ row: orderPayments, version: sql<string>`xmin::text` })
    .from(orderPayments)
    .where(eq(orderPayments.stripePaymentIntentId, paymentIntentId));
  // Production and local share one Stripe sandbox
  if (!found) return null;
  const { row } = found;
  const isUnchanged = and(
    eq(orderPayments.id, row.id),
    sql`xmin::text = ${found.version}`,
  );
  // Newest first
  const refunds: Stripe.Refund[] = [];
  for await (const refund of getStripe().refunds.list(
    { payment_intent: paymentIntentId, limit: 100 },
    REFUND_REQUEST,
  ))
    refunds.push(refund);
  const failed = refunds.filter(isFailed);
  const live = refunds.filter((refund) => !isFailed(refund));
  const done = live.filter((refund) => refund.status === "succeeded");
  const refundedCents = totalOf(done);
  const refunded = {
    refundedCents,
    refundedAt: done[0] ? new Date(done[0].created * 1000) : null,
  };
  const save = async (set: Partial<PaymentRow>) => {
    const saved = await db
      .update(orderPayments)
      .set(set)
      .where(isUnchanged)
      .returning({ id: orderPayments.id });
    return saved.length > 0;
  };
  const result = {
    orderId: row.orderId,
    failures: failed.length,
    lastRefundId: row.stripeRefundId,
  };

  if (totalOf(live) >= row.amountCents) {
    const isDone = refundedCents >= row.amountCents;
    // An older "pending" must not undo how the same refund ended
    const isOld =
      !isDone &&
      (row.refundStatus === "succeeded" || row.refundStatus === "failed") &&
      row.stripeRefundId === live[0].id;
    if (
      !isOld &&
      !(await save({
        ...refunded,
        stripeRefundId: live[0].id,
        refundStatus: isDone ? "succeeded" : "pending",
      }))
    )
      return "changed";
    return { ...result, isDue: false };
  }

  const isWhole =
    row.refundStatus !== null ||
    failed.some((refund) => refund.amount >= row.amountCents);
  if (!isWhole || failed.length === 0) {
    if (refundedCents !== row.refundedCents && !(await save(refunded)))
      return "changed";
    return { ...result, isDue: isWhole };
  }
  // Only we mark a refund as due, and our refunds carry the payment's id
  const isOurs =
    row.refundStatus === "due" ||
    failed.some((refund) => refund.metadata?.paymentId === row.id);
  if (!isOurs) {
    const kept = await keepPaid(row, refunded, isUnchanged);
    if (kept === "changed") return kept;
    if (kept) return { ...result, isDue: false };
  }
  const [{ id: lastRefundId }] = failed;
  // Unchanged stays unsaved, so updatedAt says since when it is due
  const isSaved =
    row.refundStatus === "failed" &&
    row.stripeRefundId === lastRefundId &&
    row.refundedCents === refundedCents;
  if (
    !isSaved &&
    !(await save({
      ...refunded,
      stripeRefundId: lastRefundId,
      refundStatus: "failed",
    }))
  )
    return "changed";
  return { ...result, lastRefundId, isDue: true };
}

/** Orders that a paid Maker is working on, or finished. */
const PAID_FOR = ["accepted", "printing", "ready", "collected"];

/**
 * A full refund made by hand failed, or was cancelled: the order is paid
 * again if it still stands. False when the money has to go back anyway,
 * because the order ended or another payment is kept for it.
 */
const keepPaid = (
  row: PaymentRow,
  refunded: Pick<PaymentRow, "refundedCents" | "refundedAt">,
  isUnchanged: SQL | undefined,
) =>
  db.transaction(async (tx) => {
    // Locked, so that a cancel at the same time sees it as paid, or we see the cancel
    const [order] = await tx
      .select({ status: orders.status, makerUserId: orders.makerUserId })
      .from(orders)
      .where(eq(orders.id, row.orderId))
      .for("update");
    if (
      !order ||
      !PAID_FOR.includes(order.status) ||
      order.makerUserId !== row.makerUserId
    )
      return false;
    const [other] = await tx
      .select({ id: orderPayments.id })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, row.orderId),
          ne(orderPayments.id, row.id),
          PAID_AND_KEPT,
        ),
      );
    if (other) return false;
    const kept = await tx
      .update(orderPayments)
      .set({ ...refunded, refundStatus: null, stripeRefundId: null })
      .where(isUnchanged)
      .returning({ id: orderPayments.id });
    return kept.length > 0 || ("changed" as const);
  });

const isFailed = ({ status }: Stripe.Refund) =>
  status === "failed" || status === "canceled";

const totalOf = (refunds: Stripe.Refund[]) =>
  refunds.reduce((total, refund) => total + refund.amount, 0);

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
  // Not a Tinkroo destination charge
  if (!transfer) return true;
  /** Kept for the Maker's statements. */
  const saveReversed = (disputeReversedCents: number) =>
    db
      .update(orderPayments)
      .set({ disputeReversedCents })
      .where(eq(orderPayments.stripePaymentIntentId, intentId));
  // Already reversed for this dispute. Checked before working out the amount,
  // which shrinks after the first reversal and would then clash with the
  // idempotency key on a redelivery.
  const reversals = await stripe.transfers.listReversals(transfer.id, {
    limit: 100,
  });
  const reversed = reversals.data.find(
    (r) => r.metadata?.disputeId === dispute.id,
  );
  if (reversed) {
    await saveReversed(reversed.amount);
    return true;
  }
  // The Maker's share of the disputed amount; Tinkroo covers its own fee
  const makerShare = charge.amount - (charge.application_fee_amount ?? 0);
  const amount = Math.min(
    Math.round((dispute.amount * makerShare) / charge.amount),
    transfer.amount - transfer.amount_reversed,
  );
  // Nothing left to take back, for example after an earlier refund
  if (amount <= 0) return true;
  await stripe.transfers.createReversal(
    transfer.id,
    { amount, metadata: { disputeId: dispute.id, paymentIntentId: intentId } },
    { idempotencyKey: `dispute-reversal:${dispute.id}` },
  );
  await saveReversed(amount);
  return true;
}
