import "server-only";
import type { db as postgres } from "@web/db";
import {
  orderChatMessages,
  orderChats,
  orderEvents,
  orderPayments,
  orderReleases,
  orders as orderTable,
} from "@web/db/schema/orders";
import { cancelOpenPayments, issueRefunds } from "@web/lib/payments";
import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { dayLabel, timeLabel } from "../time";
import type { OrderStatus } from "../types";
import type { Snapshot } from "./rows";

/*
 * The allowed order status moves, and what makes each one. Every status is
 * written by setStatus below, except the two marked *.
 *
 * | From                                   | To        | By                                   |
 * | -------------------------------------- | --------- | ------------------------------------ |
 * | (new)                                  | requested | sendRequest*                         |
 * | requested                              | requested | askOtherMakers, once: a new round    |
 * | requested                              | expired   | expireRequests*, after 24 hours      |
 * | requested                              | accepted  | acceptRequest                        |
 * | expired, released                      | requested | chooseMakersAgain: a new round       |
 * | accepted (not paid)                    | released  | declinePrice, releaseUnpaid          |
 * | accepted, printing                     | released  | releaseJob: refunded if paid         |
 * | accepted (paid)                        | printing  | startPrinting                        |
 * | printing                               | ready     | markReady, with every model printed  |
 * | ready (handed over)                    | collected | confirmCollected                     |
 * | requested, expired, released, accepted | cancelled | cancelOrder: refunded if paid        |
 *
 * Nothing follows collected or cancelled.
 */

type Tx = Parameters<Parameters<typeof postgres.transaction>[0]>[0];

/**
 * Locks the order for the rest of the transaction and returns it as it is
 * now, so checks that race (accepting, paying, releasing) see the latest state.
 */
export async function lockOrder(tx: Tx, id: string) {
  const [current] = await tx
    .select()
    .from(orderTable)
    .where(eq(orderTable.id, id))
    .for("update");
  return current;
}

/**
 * Moves the order to `status` and adds the event, but only if it is still in
 * one of `from` (and matches `also`). False if someone changed it first.
 */
export async function setStatus(
  tx: Tx,
  id: string,
  from: OrderStatus[],
  status: OrderStatus,
  at: Date,
  set: Partial<typeof orderTable.$inferInsert> = {},
  also?: SQL,
) {
  const moved = await tx
    .update(orderTable)
    .set({ ...set, status, updatedAt: at })
    .where(and(eq(orderTable.id, id), inArray(orderTable.status, from), also))
    .returning({ id: orderTable.id });
  if (moved.length === 0) return false;
  await tx.insert(orderEvents).values({ orderId: id, status, at });
  return true;
}

/** A message from Tinkroo in the chat with that owner, if there is one. */
export async function postSystem(
  tx: Tx,
  s: Snapshot,
  orderId: string,
  ownerId: string,
  text: string,
  at = new Date(),
) {
  if (!s.chats.some((c) => c.orderId === orderId && c.ownerId === ownerId))
    return;
  await tx.insert(orderChatMessages).values({
    orderId,
    makerUserId: ownerId,
    text,
    createdAt: at,
  });
}

/** Turns the chat with that owner read-only. */
export async function closeChat(
  tx: Tx,
  orderId: string,
  ownerId: string,
  at: Date,
) {
  await tx
    .update(orderChats)
    .set({ closedAt: at })
    .where(
      and(eq(orderChats.orderId, orderId), eq(orderChats.makerUserId, ownerId)),
    );
}

/** Marks the order's payment for a full refund; settlePayments issues it after the commit. */
export async function refundDue(tx: Tx, orderId: string) {
  await tx
    .update(orderPayments)
    .set({ refundStatus: "due" })
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        eq(orderPayments.status, "succeeded"),
        isNull(orderPayments.refundStatus),
      ),
    );
}

/** After an order leaves "accepted": stop unpaid payments and refund paid ones. */
export async function settlePayments(id: string, makerUserId?: string) {
  try {
    await cancelOpenPayments(id, makerUserId);
    await issueRefunds(id);
  } catch (error) {
    // Refunds left "due" are tried again on the next sync or refund call
    console.error("[stripe] couldn't settle payments", { orderId: id }, error);
  }
}

/** Takes an accepted, unpaid order from its Maker, for the customer to choose again. */
export async function backToCustomer(
  tx: Tx,
  order: typeof orderTable.$inferSelect,
  ownerId: string,
  at: Date,
  /** Why, as saved with the release, and what the chat says. */
  { reason, note }: { reason: string; note: string },
) {
  await setStatus(tx, order.id, ["accepted"], "released", at, {
    makerUserId: null,
    readyOn: null,
    quoteTotalCents: null,
    quoteNote: null,
    collectionCode: null,
    acceptedAt: null,
  });
  await tx.insert(orderReleases).values({
    orderId: order.id,
    makerUserId: ownerId,
    reason,
    at,
    acceptedAt: order.acceptedAt,
    byCustomer: true,
  });
  await closeChat(tx, order.id, ownerId, at);
  await tx.insert(orderChatMessages).values({
    orderId: order.id,
    makerUserId: ownerId,
    text: `${note} · ${dayLabel(at)} ${timeLabel(at)}`,
    createdAt: at,
  });
}

/** Still this owner's job. */
export const stillMine = (s: Snapshot) => eq(orderTable.makerUserId, s.me);
