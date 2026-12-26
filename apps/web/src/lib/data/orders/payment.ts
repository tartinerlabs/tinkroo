import "server-only";
import { db as postgres } from "@web/db";
import { orderPayments, orders as orderTable } from "@web/db/schema/orders";
import {
  latestPaymentIntentId,
  PaymentError,
  preparePayment,
  type SavedCardsSession,
  syncPayment,
} from "@web/lib/payments";
import { notify } from "@web/lib/push";
import { and, eq, isNull } from "drizzle-orm";
import { SERVICE_FEE_CENTS } from "../pricing";
import { fail, ok } from "../result";
import { PAY_WITHIN_MS } from "../time";
import type { ActionResult } from "../types";
import { myOrderRow, userRow } from "./rows";
import { loadSnapshot } from "./snapshot";
import { backToCustomer, lockOrder, settlePayments } from "./transitions";

/**
 * Opens payment for an accepted order: the Maker's total plus the service fee,
 * as a Stripe destination charge. The browser or app shows Stripe's payment
 * form with the client secret; only Stripe's copy marks it paid.
 */
export async function startPayment(id: string): Promise<
  ActionResult<{
    clientSecret: string;
    publishableKey: string;
    savedCards?: SavedCardsSession;
  }>
> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const notWaiting = fail(
    "invalid_state",
    "This order isn't waiting for payment.",
  );
  if (row.status !== "accepted" || !row.quote || !row.ownerId)
    return notWaiting;
  if (row.payment) return fail("invalid_state", "You've already paid.");
  const [current] = await postgres
    .select({
      status: orderTable.status,
      makerUserId: orderTable.makerUserId,
      acceptedAt: orderTable.acceptedAt,
      quoteTotalCents: orderTable.quoteTotalCents,
    })
    .from(orderTable)
    .where(eq(orderTable.id, id));
  if (
    current?.status !== "accepted" ||
    !current.makerUserId ||
    !current.acceptedAt ||
    current.quoteTotalCents === null
  )
    return notWaiting;
  if (Date.now() >= current.acceptedAt.getTime() + PAY_WITHIN_MS)
    return fail("invalid_state", "The time to pay for this order has ended.");
  try {
    const started = await preparePayment({
      orderId: id,
      customerUserId: s.me,
      makerUserId: current.makerUserId,
      acceptedAt: current.acceptedAt,
      quoteCents: current.quoteTotalCents,
      serviceFeeCents: SERVICE_FEE_CENTS,
    });
    if (started.kind === "paid")
      return fail("invalid_state", "You've already paid.");
    if (started.kind === "processing")
      return fail(
        "invalid_state",
        "Your payment is still going through. Check back in a minute.",
      );
    // The order can go back while Stripe answers: never hand out a payment
    // form for an order that's gone
    const [still] = await postgres
      .select({ id: orderTable.id })
      .from(orderTable)
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "accepted"),
          eq(orderTable.acceptedAt, current.acceptedAt),
        ),
      );
    if (!still) {
      // Only this Maker's payment: the next Maker's may be open by now
      await settlePayments(id, current.makerUserId);
      return notWaiting;
    }
    return {
      ok: true,
      data: {
        clientSecret: started.clientSecret,
        publishableKey: started.publishableKey,
        savedCards: started.savedCards,
      },
    };
  } catch (error) {
    if (error instanceof PaymentError)
      return fail("invalid_state", error.message);
    console.error("[stripe] couldn't start payment", { orderId: id }, error);
    return fail("unavailable", "Couldn't start the payment. Try again.");
  }
}

/**
 * Re-reads the payment from Stripe straight after the customer pays, so the
 * order shows as paid without waiting for the webhook.
 */
export async function confirmPayment(
  id: string,
): Promise<ActionResult<{ paid: boolean }>> {
  const s = await loadSnapshot(id);
  if (!myOrderRow(s, id)) return fail("not_found", "Order not found.");
  const intentId = await latestPaymentIntentId(id);
  if (!intentId) return fail("invalid_state", "There's no payment to check.");
  try {
    await syncPayment(intentId);
  } catch (error) {
    console.error(`[stripe] couldn't check payment ${intentId}`, error);
    return fail("unavailable", "Couldn't check the payment. Try again.");
  }
  const [paid] = await postgres
    .select({ id: orderPayments.id })
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.stripePaymentIntentId, intentId),
        eq(orderPayments.status, "succeeded"),
        isNull(orderPayments.refundStatus),
      ),
    );
  return { ok: true, data: { paid: !!paid } };
}

/** The customer turns down the maker's price; the order goes back to choosing makers. */
export async function declinePrice(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "accepted" || !row.ownerId)
    return fail("invalid_state", "This order isn't waiting for payment.");
  if (row.payment)
    return fail(
      "invalid_state",
      "You've paid, so the price can't be declined.",
    );
  const ownerId = row.ownerId;
  const at = new Date();
  const result = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    if (current.status !== "accepted" || current.makerUserId !== ownerId)
      return fail("invalid_state", "This order isn't waiting for payment.");
    const paid = await tx
      .select({ id: orderPayments.id })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          eq(orderPayments.status, "succeeded"),
          isNull(orderPayments.refundStatus),
        ),
      );
    if (paid.length > 0)
      return fail(
        "invalid_state",
        "You've paid, so the price can't be declined.",
      );
    await backToCustomer(tx, current, ownerId, at, {
      reason: "You declined the price",
      note: `${userRow(s, row.customerId).firstName} declined the price`,
    });
    return ok;
  });
  if (result.ok) {
    // A payment form left open can't be paid now
    await settlePayments(id);
    notify([ownerId], {
      kind: "customerCancelled",
      title: `${userRow(s, row.customerId).firstName} did not accept your price · ${row.title}`,
      body: "The order stopped. Do not start the print.",
      url: `/jobs/${id}`,
    });
  }
  return result;
}
