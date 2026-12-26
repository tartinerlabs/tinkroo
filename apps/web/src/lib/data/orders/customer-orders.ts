import "server-only";
import { db as postgres } from "@web/db";
import {
  orderCandidates,
  orderChatMessages,
  orderChats,
  orders as orderTable,
} from "@web/db/schema/orders";
import { sendEmails } from "@web/lib/email";
import { notify } from "@web/lib/push";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { after } from "next/server";
import { COLOURS } from "../catalogue";
import { SERVICE_FEE_CENTS } from "../pricing";
import { fail, ok } from "../result";
import { dayLabel, PAY_WITHIN_MS, timeLabel } from "../time";
import {
  type ActionResult,
  type Order,
  type OrderStatus,
  RATING_TAGS,
  type RatingInput,
  REPORT_REASONS,
  type ReportReason,
} from "../types";
import { customerChatSummary } from "./chat";
import type { OrderRow } from "./row-types";
import {
  alreadyAsked,
  byUpdated,
  displayName,
  maker,
  myOrderRow,
  ownerRow,
  ownerSummary,
  type Snapshot,
  toLine,
  totals,
  userRow,
} from "./rows";
import { loadSnapshot, readSnapshot } from "./snapshot";
import {
  closeChat,
  lockOrder,
  postSystem,
  refundDue,
  setStatus,
  settlePayments,
} from "./transitions";

function toOrder(s: Snapshot, row: OrderRow): Order {
  const first = row.lines[0];
  const release = row.releases.at(-1);
  const withOwner =
    row.ownerId &&
    (row.status === "accepted" ||
      row.status === "printing" ||
      row.status === "ready");
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    lines: row.lines.map(toLine),
    file: {
      name: first.files[0]?.name ?? first.name,
      sizeBytes: first.files.reduce((n, f) => n + f.sizeBytes, 0),
      dimensionsMm: first.sizeMm,
    },
    material: first.material,
    colour: COLOURS[first.colourId],
    quantity: first.quantity,
    notes: first.note,
    gramsEach: first.gramsEach,
    minutesEach: first.minutesEach,
    pickupArea: row.pickupArea,
    travel: row.travel,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    events: row.events,
    owner: row.ownerId ? ownerSummary(s, row.ownerId) : undefined,
    expectedReadyOn: row.readyOn,
    quote: row.ownerId && row.quote ? { ...row.quote } : undefined,
    serviceFeeCents: SERVICE_FEE_CENTS,
    payment: row.payment && { ...row.payment },
    payBy:
      row.status === "accepted" && !row.payment && row.acceptedAt
        ? new Date(Date.parse(row.acceptedAt) + PAY_WITHIN_MS).toISOString()
        : undefined,
    report: row.report && { ...row.report },
    pickup: withOwner
      ? {
          postalCode: ownerRow(s, row.ownerId as string).postalCode ?? "",
          window: row.status === "ready" ? row.pickupWindow : undefined,
        }
      : undefined,
    collectionCode: withOwner ? row.collectionCode : undefined,
    handedOverAt: row.handedOverAt,
    release: release && {
      ownerName: displayName(userRow(s, release.ownerId)),
      reason: release.reason,
      at: release.at,
      cause: release.cause,
      byCustomer: release.cause !== "makerReleased" || undefined,
    },
    round: row.round,
    candidates: row.candidates
      .map((c) => ({
        maker: maker(s, c.ownerId, c.distanceKm),
        state: c.state,
        note: c.note,
      }))
      .sort((a, b) => a.maker.distanceKm - b.maker.distanceKm),
    // Once a round has ended, its owners count as asked before too.
    askedBefore: (row.status === "expired" || row.status === "released"
      ? alreadyAsked(row)
      : row.askedBefore
    ).map((id) => maker(s, id, row.distances?.[id] ?? 0)),
    sentAt: row.sentAt,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    printingAt: row.printingAt,
    readyAt: row.readyAt,
    collectedAt: row.collectedAt,
    cancelledAt: row.cancelledAt,
    chat: customerChatSummary(s, row),
    rating: row.rating && {
      orderId: row.id,
      stars: row.rating.stars,
      tags: [...row.rating.tags],
      comment: row.rating.comment,
      customerFirstName: userRow(s, row.customerId).firstName,
      at: row.rating.at,
    },
  };
}

export async function listMyOrders(): Promise<Order[]> {
  const s = await readSnapshot();
  return s.orders
    .filter((o) => o.customerId === s.me)
    .sort(byUpdated)
    .map((o) => toOrder(s, o));
}

export async function getMyOrder(id: string): Promise<Order | null> {
  const s = await readSnapshot(id);
  const row = myOrderRow(s, id);
  return row ? toOrder(s, row) : null;
}

const cantCancel = (status: OrderStatus) =>
  fail(
    "invalid_state",
    status === "printing"
      ? "The Maker started to print this order, so you can't cancel it now."
      : "This order can't be cancelled now.",
  );

/** Cancels an order that isn't being printed yet, with a full refund if it's paid. */
export async function cancelOrder(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const cancellable: OrderStatus[] = [
    "requested",
    "expired",
    "released",
    "accepted",
  ];
  if (!cancellable.includes(row.status)) return cantCancel(row.status);
  const at = new Date();
  const firstName = userRow(s, row.customerId).firstName;
  // A Maker may have accepted since the snapshot: only `current` has them
  let makerId: string | null = null;
  const result = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    const moved = await setStatus(tx, id, cancellable, "cancelled", at, {
      cancelledAt: at,
    });
    // The Maker may have started to print meanwhile
    if (!moved) return cantCancel(current.status);
    await tx
      .update(orderCandidates)
      .set({ state: "cleared" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, current.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    if (current.makerUserId) {
      await closeChat(tx, id, current.makerUserId, at);
      await refundDue(tx, id);
      const [chat] = await tx
        .select({ orderId: orderChats.orderId })
        .from(orderChats)
        .where(
          and(
            eq(orderChats.orderId, id),
            eq(orderChats.makerUserId, current.makerUserId),
          ),
        );
      if (chat)
        await tx.insert(orderChatMessages).values({
          orderId: id,
          makerUserId: current.makerUserId,
          text: `${firstName} cancelled the order · ${dayLabel(at)} ${timeLabel(at)}`,
          createdAt: at,
        });
    }
    makerId = current.makerUserId;
    return ok;
  });
  if (!result.ok) return result;
  notify([makerId], {
    kind: "customerCancelled",
    title: `${firstName} cancelled the order · ${row.title}`,
    body: "Do not start the print.",
    url: `/jobs/${id}`,
  });
  await settlePayments(id);
  return ok;
}

/** The customer confirms they collected every piece. */
export async function confirmCollected(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "ready" || !row.handedOverAt)
    return fail("invalid_state", "The Maker hasn't handed this over yet.");
  const at = new Date();
  const collected = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      id,
      ["ready"],
      "collected",
      at,
      { collectedAt: at },
      isNotNull(orderTable.handedOverAt),
    );
    if (!moved) return false;
    if (row.ownerId)
      await postSystem(
        tx,
        s,
        id,
        row.ownerId,
        `${userRow(s, row.customerId).firstName} marked the order collected · ${dayLabel(at)} ${timeLabel(at)}`,
        at,
      );
    return true;
  });
  return collected
    ? ok
    : fail("invalid_state", "The Maker hasn't handed this over yet.");
}

/** Longest comment on a rating. */
const RATING_COMMENT_MAX = 500;

/** Rate the maker of a collected order, once. */
export async function rateOrder(
  id: string,
  input: RatingInput,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "collected" || !row.ownerId)
    return fail("invalid_state", "You can rate your Maker after you collect.");
  if (row.rating)
    return fail("invalid_state", "You've already rated this order.");
  if (!Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5)
    return fail("invalid_input", "Choose 1 to 5 stars.");
  if (input.tags.some((t) => !RATING_TAGS.includes(t)))
    return fail("invalid_input", "Choose from the tags shown.");
  const comment = input.comment?.trim();
  if (comment && comment.length > RATING_COMMENT_MAX)
    return fail(
      "invalid_input",
      `Keep your comment under ${RATING_COMMENT_MAX} characters.`,
    );
  const rated = await postgres
    .update(orderTable)
    .set({
      ratingStars: input.stars,
      ratingTags: [...new Set(input.tags)],
      ratingComment: comment || null,
      ratedAt: new Date(),
    })
    .where(
      and(
        eq(orderTable.id, id),
        eq(orderTable.status, "collected"),
        isNull(orderTable.ratedAt),
      ),
    )
    .returning({ id: orderTable.id });
  return rated.length
    ? ok
    : fail("invalid_state", "You've already rated this order.");
}

const REPORT_DETAILS_MAX = 1000;

/** Reports a problem with a paid order. The maker's payout is held while it's open. */
export async function reportProblem(
  id: string,
  reason: ReportReason,
  details?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (!row.payment || !row.ownerId)
    return fail("invalid_state", "You can report a problem once you've paid.");
  if (row.report)
    return fail("invalid_state", "You've already reported this order.");
  if (!REPORT_REASONS.includes(reason))
    return fail("invalid_input", "Choose what went wrong.");
  const text = details?.trim();
  if (reason === "other" && !text)
    return fail("invalid_input", "Tell us what went wrong.");
  if (text && text.length > REPORT_DETAILS_MAX)
    return fail(
      "invalid_input",
      `Keep it under ${REPORT_DETAILS_MAX} characters.`,
    );
  const ownerId = row.ownerId;
  const result = await postgres.transaction(async (tx) => {
    const reported = await tx
      .update(orderTable)
      .set({
        reportReason: reason,
        reportDetails: text || null,
        reportedAt: new Date(),
      })
      .where(and(eq(orderTable.id, id), isNull(orderTable.reportedAt)))
      .returning({ id: orderTable.id });
    if (reported.length === 0)
      return fail("invalid_state", "You've already reported this order.");
    await tx
      .update(orderChats)
      .set({ disputeOpen: true })
      .where(
        and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, ownerId)),
      );
    return ok;
  });
  if (result.ok)
    after(() =>
      sendEmails([
        { type: "report", to: "support", orderId: id },
        { type: "report", to: "customer", orderId: id },
      ]),
    );
  return result;
}
