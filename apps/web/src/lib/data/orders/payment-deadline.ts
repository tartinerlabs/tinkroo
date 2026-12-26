import "server-only";
import { db as postgres } from "@web/db";
import { orderPayments, orders as orderTable } from "@web/db/schema/orders";
import { formatDateTime } from "@web/lib/format";
import {
  cancelOpenPayments,
  resumeRefunds,
  STILL_OPEN,
  syncPayment,
} from "@web/lib/payments";
import { notify } from "@web/lib/push";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { after } from "next/server";
import { PAY_WITHIN_MS } from "../time";
import type { OrderRow } from "./row-types";
import { loadPeople, UNPAID } from "./rows";
import { backToCustomer, lockOrder } from "./transitions";

/**
 * An order still waiting for payment since `acceptedAt`, after asking Stripe:
 * someone can pay and close the page before we hear of it. Throws when Stripe
 * can't be reached, so nobody loses an order they paid for.
 */
async function waitingForPayment(id: string, acceptedAt: Date) {
  const waiting = and(
    eq(orderTable.id, id),
    eq(orderTable.status, "accepted"),
    eq(orderTable.acceptedAt, acceptedAt),
  );
  const [before] = await postgres
    .select({ id: orderTable.id })
    .from(orderTable)
    .where(waiting);
  if (!before) return null;
  const open = await postgres
    .select({ intentId: orderPayments.stripePaymentIntentId })
    .from(orderPayments)
    .where(and(eq(orderPayments.orderId, id), STILL_OPEN));
  for (const { intentId } of open) if (intentId) await syncPayment(intentId);
  const [[order], payments] = await Promise.all([
    postgres.select().from(orderTable).where(waiting),
    postgres
      .select({ status: orderPayments.status })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          inArray(orderPayments.status, ["succeeded", "processing"]),
          isNull(orderPayments.refundStatus),
        ),
      ),
  ]);
  if (!order || payments.some((p) => p.status === "succeeded")) return null;
  return { order, isProcessing: payments.length > 0 };
}

/** Reminds a customer who hasn't paid, a few hours before the time to pay ends. */
export async function remindToPay(id: string, acceptedAt: Date) {
  const waiting = await waitingForPayment(id, acceptedAt);
  if (!waiting || waiting.isProcessing) return;
  const { order } = waiting;
  const payBy = new Date(acceptedAt.getTime() + PAY_WITHIN_MS);
  notify([order.customerUserId], {
    kind: "accepted",
    title: `Pay for your order · ${order.title}`,
    body: `Pay before ${formatDateTime(payBy.toISOString())}. If you do not pay, the order stops.`,
    url: `/orders/${id}`,
  });
}

/**
 * Sends an order back to the customer when it isn't paid in time. Safe by
 * several at once: only one of them moves it and tells people.
 */
export async function releaseUnpaid(
  id: string,
  acceptedAt: Date,
): Promise<"processing" | undefined> {
  if (Date.now() < acceptedAt.getTime() + PAY_WITHIN_MS) return;
  const waiting = await waitingForPayment(id, acceptedAt);
  if (!waiting) return;
  if (waiting.isProcessing) return "processing";
  const { customerUserId, makerUserId, title } = waiting.order;
  if (!makerUserId) return;
  // First, while a failure can still be tried again: an order that's gone must
  // not have a payment form someone can still pay
  await cancelOpenPayments(id, makerUserId);
  const [customer] = await loadPeople([customerUserId]);
  const at = new Date();
  const released = await postgres.transaction(async (tx) => {
    // Locks the order, so a payment arriving now waits and is refunded
    const current = await lockOrder(tx, id);
    if (
      current?.status !== "accepted" ||
      current.makerUserId !== makerUserId ||
      current.acceptedAt?.getTime() !== acceptedAt.getTime()
    )
      return;
    const payments = await tx
      .select({ status: orderPayments.status })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          eq(orderPayments.makerUserId, makerUserId),
          ne(orderPayments.status, "canceled"),
          isNull(orderPayments.refundStatus),
        ),
      );
    if (payments.some((p) => p.status === "succeeded")) return;
    // Couldn't be cancelled, so it might still be paid
    if (payments.length > 0) return "processing";
    await backToCustomer(tx, current, makerUserId, at, {
      reason: UNPAID,
      note: `${customer.firstName} did not pay in 24 hours`,
    });
    return "released";
  });
  if (released !== "released") return released;
  notify([customerUserId], {
    kind: "requestEnded",
    title: `You did not pay in 24 hours · ${title}`,
    body: "The order stopped. You can select other Makers.",
    url: `/orders/${id}`,
  });
  notify([makerUserId], {
    kind: "customerCancelled",
    title: `${customer.firstName} did not pay for the order · ${title}`,
    body: "The order stopped. Do not start the print.",
    url: `/jobs/${id}`,
  });
}

/**
 * Releases orders whose time to pay ended without their timer, and resumes
 * refunds that nothing is trying to make. After the response, since it asks
 * Stripe: the next look shows it.
 */
export function releaseOverdue(rows: OrderRow[]) {
  if (rows.length > 0)
    after(() =>
      resumeRefunds(rows.map((row) => row.id)).catch((error) =>
        console.error("[stripe] couldn't resume refunds", error),
      ),
    );
  const now = Date.now();
  for (const { id, status, payment, acceptedAt } of rows) {
    if (status !== "accepted" || payment || !acceptedAt) continue;
    const since = new Date(acceptedAt);
    if (now < since.getTime() + PAY_WITHIN_MS) continue;
    after(() =>
      releaseUnpaid(id, since).catch((error) =>
        console.error("[orders] couldn't release", { id }, error),
      ),
    );
  }
}
