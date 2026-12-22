import "server-only";
import { db } from "@web/db";
import { orderPayments, orders } from "@web/db/schema/orders";
import type { ActionResult } from "@web/lib/data/types";
import { ensureStripeCustomer, stripeCustomerId } from "@web/lib/payments";
import { getStripe } from "@web/lib/stripe";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { fail, ok } from "../result";
import { signedInUser } from "../session";

// ---------- saved cards ----------

/** A card kept by Stripe. Tinkroo never has the full number. */
export type SavedCard = {
  id: string;
  /** "Visa" */
  brand: string;
  last4: string;
  /** "08/28" */
  expires: string;
  isExpired: boolean;
};

const BRANDS: Record<string, string> = {
  amex: "American Express",
  diners: "Diners Club",
  discover: "Discover",
  jcb: "JCB",
  mastercard: "Mastercard",
  unionpay: "UnionPay",
  visa: "Visa",
};

const CARDS_DOWN =
  "We couldn't reach Stripe, which keeps your cards. Try again in a minute.";

export async function listSavedCards(): Promise<ActionResult<SavedCard[]>> {
  const user = await signedInUser();
  const customerId = await stripeCustomerId(user.id);
  if (!customerId) return { ok: true, data: [] };
  try {
    const { data } = await getStripe().customers.listPaymentMethods(
      customerId,
      { type: "card", limit: 100 },
      // Someone is waiting for the page, so give up sooner than for payments
      { timeout: 8000, maxNetworkRetries: 1 },
    );
    const now = new Date();
    const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
    return {
      ok: true,
      data: data.flatMap(({ id, card }) =>
        card
          ? [
              {
                id,
                brand: BRANDS[card.brand] ?? "Card",
                last4: card.last4,
                expires: `${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}`,
                isExpired: card.exp_year * 12 + card.exp_month < thisMonth,
              },
            ]
          : [],
      ),
    };
  } catch (error) {
    console.error("[stripe] couldn't list saved cards", error);
    return fail("unavailable", CARDS_DOWN);
  }
}

/**
 * Opens Stripe's form to save a card without paying. The browser or app sends
 * the card straight to Stripe with the client secret.
 */
export async function startAddingCard(): Promise<
  ActionResult<{ clientSecret: string; publishableKey: string }>
> {
  const user = await signedInUser();
  try {
    const intent = await getStripe().setupIntents.create({
      customer: await ensureStripeCustomer(user.id),
      allowed_payment_method_types: ["card"],
      // Only ever charged while the customer is paying
      usage: "on_session",
    });
    if (!intent.client_secret)
      throw new Error(`SetupIntent ${intent.id} has no client secret`);
    return {
      ok: true,
      data: {
        clientSecret: intent.client_secret,
        publishableKey: process.env
          .NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY as string,
      },
    };
  } catch (error) {
    console.error("[stripe] couldn't start adding a card", error);
    return fail("unavailable", CARDS_DOWN);
  }
}

export async function removeSavedCard(id: string): Promise<ActionResult> {
  const user = await signedInUser();
  const customerId = await stripeCustomerId(user.id);
  const notFound = fail("not_found", "That card is already removed.");
  if (!customerId || typeof id !== "string" || !id) return notFound;
  const stripe = getStripe();
  try {
    // Only finds cards that belong to this account's customer
    const card = await stripe.customers.retrievePaymentMethod(customerId, id);
    await stripe.paymentMethods.detach(card.id);
    return ok;
  } catch (error) {
    if (
      error instanceof Error &&
      "statusCode" in error &&
      error.statusCode === 404
    )
      return notFound;
    console.error("[stripe] couldn't remove a card", error);
    return fail("unavailable", CARDS_DOWN);
  }
}

// ---------- receipts ----------

/** Where a refund is. Unset when there isn't one. */
export type ReceiptRefund =
  | { state: "pending" }
  | { state: "done"; at: string };

export type ReceiptSummary = {
  id: string;
  orderId: string;
  title: string;
  paidAt: string;
  totalCents: number;
  refund?: ReceiptRefund;
};

const refundOf = (row: {
  refundStatus: (typeof orderPayments.$inferSelect)["refundStatus"];
  refundedAt: Date | null;
}): ReceiptRefund | undefined => {
  if (!row.refundStatus) return undefined;
  return row.refundStatus === "succeeded" && row.refundedAt
    ? { state: "done", at: row.refundedAt.toISOString() }
    : { state: "pending" };
};

/** Every payment the customer made, refunded ones too, newest first. */
export async function listReceipts(): Promise<ReceiptSummary[]> {
  const user = await signedInUser();
  const rows = await db
    .select({
      id: orderPayments.id,
      orderId: orderPayments.orderId,
      title: orders.title,
      paidAt: orderPayments.paidAt,
      totalCents: orderPayments.amountCents,
      refundStatus: orderPayments.refundStatus,
      refundedAt: orderPayments.refundedAt,
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(
      and(
        eq(orders.customerUserId, user.id),
        eq(orderPayments.status, "succeeded"),
        isNotNull(orderPayments.paidAt),
      ),
    )
    .orderBy(desc(orderPayments.paidAt));
  return rows.flatMap(({ paidAt, refundStatus, refundedAt, ...row }) =>
    paidAt
      ? [
          {
            ...row,
            paidAt: paidAt.toISOString(),
            refund: refundOf({ refundStatus, refundedAt }),
          },
        ]
      : [],
  );
}

/**
 * A link to Stripe's receipt, by payment id or order number. Asked for each
 * time, since Stripe's links stop working after 30 days. An order paid more
 * than once (refunded, then paid again) gives the payment that stands, else
 * the newest.
 */
export async function receiptLink(
  id: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await signedInUser();
  const [row] = await db
    .select({ intentId: orderPayments.stripePaymentIntentId })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .where(
      and(
        eq(orders.customerUserId, user.id),
        eq(orderPayments.status, "succeeded"),
        id.startsWith("TK-")
          ? eq(orderPayments.orderId, id)
          : eq(sql`${orderPayments.id}::text`, id),
      ),
    )
    .orderBy(
      sql`${orderPayments.refundStatus} is null desc`,
      desc(orderPayments.paidAt),
    )
    .limit(1);
  if (!row?.intentId)
    return fail("not_found", "We couldn't find that receipt.");
  try {
    const { latest_charge: charge } = await getStripe().paymentIntents.retrieve(
      row.intentId,
      { expand: ["latest_charge"] },
      // Someone is waiting for the page, so give up sooner than for payments
      { timeout: 8000, maxNetworkRetries: 1 },
    );
    if (typeof charge !== "object" || !charge?.receipt_url)
      throw new Error(`PaymentIntent ${row.intentId} has no receipt`);
    return { ok: true, data: { url: charge.receipt_url } };
  } catch (error) {
    console.error("[stripe] couldn't open a receipt", error);
    return fail(
      "unavailable",
      "We couldn't get your receipt from Stripe. Try again in a minute.",
    );
  }
}
