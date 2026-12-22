import "server-only";
import { db } from "@web/db";
import { makerProfiles } from "@web/db/schema/makers";
import { orderPayments, orders } from "@web/db/schema/orders";
import { userSettings } from "@web/db/schema/settings";
import type { ActionResult, PaymentMethod } from "@web/lib/data/types";
import { ensureStripeCustomer, stripeCustomerId } from "@web/lib/payments";
import { getStripe } from "@web/lib/stripe";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { COLOURS, MATERIALS } from "../mock-store";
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

export type Receipt = ReceiptSummary & {
  receiptNumber: string;
  method: PaymentMethod;
  makerName: string;
  priceCents: number;
  serviceFeeCents: number;
  refundedCents: number;
  customerName: string;
  company: ReceiptCompany | null;
  lines: {
    id: string;
    name: string;
    material: string;
    colour: string;
    quantity: number;
  }[];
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
 * One receipt, by its own id or by order number. An order paid more than once
 * (refunded, then paid again) gives the payment that stands, else the newest.
 */
export async function getReceipt(id: string): Promise<Receipt | null> {
  const user = await signedInUser();
  const [row] = await db
    .select({
      payment: orderPayments,
      title: orders.title,
      makerName: makerProfiles.displayName,
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .innerJoin(
      makerProfiles,
      eq(makerProfiles.userId, orderPayments.makerUserId),
    )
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
  if (!row?.payment.paidAt || !row.payment.receiptNumber) return null;
  const { payment } = row;
  const [lines, company] = await Promise.all([
    db.query.orderLines.findMany({
      where: { orderId: payment.orderId },
      orderBy: { position: "asc" },
    }),
    getReceiptCompany(),
  ]);
  return {
    id: payment.id,
    orderId: payment.orderId,
    title: row.title,
    paidAt: row.payment.paidAt.toISOString(),
    totalCents: payment.amountCents,
    refund: refundOf(payment),
    receiptNumber: row.payment.receiptNumber,
    method: payment.method ?? "card",
    makerName: row.makerName ?? "Maker",
    priceCents: payment.quoteCents,
    serviceFeeCents: payment.serviceFeeCents,
    refundedCents: payment.refundedCents,
    customerName: user.name,
    company,
    lines: lines.map((l) => ({
      id: l.id,
      name: l.name,
      material: MATERIALS.find((m) => m.id === l.material)?.name ?? l.material,
      colour: COLOURS[l.colourId]?.name ?? l.colourId,
      quantity: l.quantity,
    })),
  };
}

// ---------- company on receipts ----------

export type ReceiptCompany = { name: string; uen: string };

const COMPANY_NAME_MAX = 100;

/**
 * The three forms of UEN ACRA gives out: businesses (53012345D), local
 * companies (201912345K, starting with the year) and others (T08LL1234A).
 */
const UEN =
  /^(\d{8}[A-Z]|(18|19|20)\d{7}[A-Z]|[RST]\d{2}[A-Z][A-Z0-9]\d{4}[A-Z])$/;

export async function getReceiptCompany(): Promise<ReceiptCompany | null> {
  const user = await signedInUser();
  const [row] = await db
    .select({ name: userSettings.companyName, uen: userSettings.companyUen })
    .from(userSettings)
    .where(eq(userSettings.userId, user.id));
  return row?.name && row.uen ? { name: row.name, uen: row.uen } : null;
}

/** Shows a company on all the customer's receipts, or takes it off with null. */
export async function setReceiptCompany(
  company: ReceiptCompany | null,
): Promise<ActionResult> {
  const user = await signedInUser();
  const name = company ? String(company.name).trim() : null;
  const uen = company
    ? String(company.uen).replace(/\s/g, "").toUpperCase()
    : null;
  if (name === "" || (name && name.length > COMPANY_NAME_MAX))
    return fail(
      "invalid_input",
      `Enter your company's name, up to ${COMPANY_NAME_MAX} letters.`,
    );
  if (uen !== null && !UEN.test(uen))
    return fail(
      "invalid_input",
      "Check your company's UEN. It's 9 or 10 letters and numbers, like 201912345K.",
    );
  const values = { companyName: name, companyUen: uen };
  await db
    .insert(userSettings)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { ...values, updatedAt: new Date() },
    });
  return ok;
}
