import "server-only";
import { db as postgres } from "@web/db";
import {
  orderCandidates,
  orderChatMessages,
  orderChats,
  orders as orderTable,
} from "@web/db/schema/orders";
import { formatSgd } from "@web/lib/format";
import { notify } from "@web/lib/push";
import { paymentDeadline } from "@web/workflows/payment-deadline";
import { and, eq, gt, sql } from "drizzle-orm";
import { after } from "next/server";
import { start } from "workflow/api";
import { COLOURS, MATERIALS } from "../catalogue";
import { MAX_TOTAL_CENTS, REASON_MAX } from "../limits";
import { fail, ok } from "../result";
import { blockBetween, lockPair } from "../settings/privacy";
import { requestSettingsRow } from "../settings/requests";
import {
  DAY_MS,
  dayLabel,
  PAY_REMINDER_MS,
  PAY_WITHIN_MS,
  plural,
} from "../time";
import type { ActionResult, Quote, ReadyOnOption, Request } from "../types";
import type { OrderRow, OwnerRow } from "./row-types";
import {
  lineCheck,
  maker,
  myCandidate,
  ownerRow,
  requestRows,
  requestState,
  type Snapshot,
  toLine,
  totals,
} from "./rows";
import { loadSnapshot, readSnapshot } from "./snapshot";
import { setStatus } from "./transitions";

/** The reason this owner can't print the whole order, if any. */
function cantPrint(row: OrderRow, owner: OwnerRow) {
  for (const line of row.lines) {
    const check = lineCheck(line, owner);
    const material = MATERIALS.find((m) => m.id === line.material)?.name;
    if (!check.fits) return `${line.name} doesn't fit your printer`;
    if (!check.inStock)
      return `You don't have ${material} ${COLOURS[line.colourId].name} in stock`;
  }
  return undefined;
}

function toRequest(s: Snapshot, row: OrderRow): Request {
  const owner = ownerRow(s, s.me);
  const state = requestState(s, row);
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    lines: row.lines.map((l) => ({ ...toLine(l), check: lineCheck(l, owner) })),
    state,
    clearedBy:
      state === "cleared"
        ? row.status === "cancelled"
          ? "customer_cancelled"
          : "other_owner"
        : undefined,
    customerArea: row.pickupArea,
    distanceKm: myCandidate(s, row)?.distanceKm ?? 0,
    otherOwners: row.candidates.length - 1,
    clearedOwners: row.candidates.filter((c) => c.state === "cleared").length,
    sentAt: row.sentAt ?? row.createdAt,
    expiresAt: row.expiresAt ?? row.createdAt,
    estimate: myCandidate(s, row)?.estimate,
  };
}

/** Open requests for this owner, plus "accepted by someone else" cards not yet dismissed. Newest first. */
export async function listRequests(): Promise<Request[]> {
  const s = await readSnapshot();
  return requestRows(s)
    .filter((o) => {
      const state = requestState(s, o);
      return (
        state === "open" ||
        (state === "cleared" && !myCandidate(s, o)?.dismissed)
      );
    })
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))
    .map((o) => toRequest(s, o));
}

/** Any request sent to this owner, in any state. Null if it never went to them. */
export async function getRequest(id: string): Promise<Request | null> {
  const s = await readSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  return row ? toRequest(s, row) : null;
}

/**
 * Days the owner can pick when accepting. One is marked as suggested: their
 * usual time to print if they set one, otherwise from the print time.
 */
export async function getReadyOnOptions(id: string): Promise<ReadyOnOption[]> {
  const s = await readSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  const minutes = (row && totals(row.lines).minutes) ?? 0;
  const usual = (await requestSettingsRow(s.me))?.usualDays;
  const suggested = usual ?? Math.min(3, Math.max(1, Math.ceil(minutes / 600)));
  const isoDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days: { days: number; label: ReadyOnOption["label"] }[] = [
    { days: 1, label: "Tomorrow" },
    { days: 2, label: "In 2 days" },
    { days: 3, label: "In 3 days" },
  ];
  if (usual === 7) days.push({ days: 7, label: "In 1 week" });
  return days.map(({ days, label }) => ({
    isoDate: isoDate.format(new Date(Date.now() + days * DAY_MS)),
    label,
    suggested: days === suggested,
    usual: days === usual,
  }));
}

/** Longest note a maker can add to their total. */
const NOTE_MAX = 300;

/** Atomic: the first owner to accept gets the whole order; the others are cleared. */
export async function acceptRequest(
  id: string,
  readyOn: string,
  quote: Quote,
): Promise<ActionResult<{ id: string }>> {
  const s = await loadSnapshot(id);
  const row = s.orders.find((o) => o.id === id);
  const mine = row && myCandidate(s, row);
  if (!row || !mine) return fail("not_found", "Request not found.");
  if (row.customerId === s.me)
    return fail("own_order", "You can't accept your own order.");
  if (row.ownerId === s.me)
    return fail("already_yours", "You've already accepted this order.");
  if (row.status === "cancelled")
    return fail("cancelled", "The customer cancelled this order.");
  if (row.status === "expired")
    return fail("expired", "This request expired before anyone accepted it.");
  if (row.status !== "requested" || mine.state === "cleared")
    return fail("taken", "Another Maker accepted this first.");
  if (mine.state === "declined")
    return fail("invalid_state", "You declined this request.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(readyOn))
    return fail("invalid_input", "Choose when it will be ready.");
  if (
    !Number.isInteger(quote.totalCents) ||
    quote.totalCents <= 0 ||
    quote.totalCents > MAX_TOTAL_CENTS
  )
    return fail(
      "invalid_input",
      "Enter your total for this order, up to S$ 10,000.",
    );
  const note = quote.note?.trim();
  if (note && note.length > NOTE_MAX)
    return fail("invalid_input", `Keep the note under ${NOTE_MAX} characters.`);
  if (mine.estimate && quote.totalCents > mine.estimate.highCents && !note)
    return fail(
      "invalid_input",
      "Your total is above the customer’s estimate. Add a note saying what the extra is for.",
    );
  const reason = cantPrint(row, ownerRow(s, s.me));
  if (reason) return fail("no_stock", `${reason}.`);
  const settings = await requestSettingsRow(s.me);

  const at = new Date();
  const t = totals(row.lines);
  const customerId = row.customerId;
  const won = await postgres.transaction(async (tx) => {
    await lockPair(tx, s.me, customerId);
    if (await blockBetween(s.me, customerId, tx)) return "blocked";
    // Only while it's still open, unexpired, and still waiting on me
    const moved = await setStatus(
      tx,
      id,
      ["requested"],
      "accepted",
      at,
      {
        makerUserId: s.me,
        acceptedAt: at,
        readyOn,
        quoteTotalCents: quote.totalCents,
        quoteNote: note || null,
        collectionCode: String(1000 + Math.floor(Math.random() * 9000)),
      },
      and(
        eq(orderTable.round, row.round),
        gt(orderTable.expiresAt, at),
        sql`exists (select 1 from ${orderCandidates} where ${orderCandidates.orderId} = ${id} and ${orderCandidates.round} = ${row.round} and ${orderCandidates.makerUserId} = ${s.me} and ${orderCandidates.state} = 'waiting')`,
      ),
    );
    if (!moved) return false;
    // Only owners still waiting are cleared; a decline stays a decline
    await tx
      .update(orderCandidates)
      .set({ state: "accepted" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.makerUserId, s.me),
        ),
      );
    await tx
      .update(orderCandidates)
      .set({ state: "cleared" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    await tx
      .insert(orderChats)
      .values({ orderId: id, makerUserId: s.me, makerLastReadAt: at });
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: s.me,
      text: `Order ${id} accepted · ${plural(t.models, "model")}, ${plural(t.pieces, "piece")} · ${dayLabel(at)}`,
      createdAt: at,
    });
    if (settings?.firstMessage)
      await tx.insert(orderChatMessages).values({
        orderId: id,
        makerUserId: s.me,
        authorUserId: s.me,
        text: settings.firstMessage,
        // After Tinkroo's message above: the chat is in time order
        createdAt: new Date(at.getTime() + 1),
      });
    return true;
  });
  if (won === "blocked")
    return fail("invalid_state", "This request is no longer open.");
  if (won) {
    const payBy = new Date(at.getTime() + PAY_WITHIN_MS);
    const remindAt = new Date(payBy.getTime() - PAY_REMINDER_MS);
    after(() =>
      start(paymentDeadline, [
        { orderId: id, acceptedAt: at, remindAt, payBy },
      ]).catch((error) =>
        console.error("[orders] couldn't start the payment timer", error),
      ),
    );
    notify([row.customerId], {
      kind: "accepted",
      title: `${maker(s, s.me, 0).displayName} accepted your order · ${row.title}`,
      body: `The total price is ${formatSgd(quote.totalCents)}. Pay for the order. Then the Maker can start the print.`,
      url: `/orders/${id}`,
    });
    return { ok: true, data: { id } };
  }
  // Someone got there first: say what happened
  const [now] = await postgres
    .select({ status: orderTable.status, expiresAt: orderTable.expiresAt })
    .from(orderTable)
    .where(eq(orderTable.id, id));
  if (now?.status === "cancelled")
    return fail("cancelled", "The customer cancelled this order.");
  if (
    now?.status === "expired" ||
    (now?.expiresAt && now.expiresAt <= new Date())
  )
    return fail("expired", "This request expired before anyone accepted it.");
  return fail("taken", "Another Maker accepted this first.");
}

/** Sets my answer to an open request in its current round. */
async function setMyCandidate(
  s: Snapshot,
  row: OrderRow,
  from: "waiting" | "declined",
  set: Partial<typeof orderCandidates.$inferInsert>,
) {
  const changed = await postgres
    .update(orderCandidates)
    .set(set)
    .where(
      and(
        eq(orderCandidates.orderId, row.id),
        eq(orderCandidates.round, row.round),
        eq(orderCandidates.makerUserId, s.me),
        eq(orderCandidates.state, from),
      ),
    )
    .returning({ orderId: orderCandidates.orderId });
  return changed.length > 0;
}

export async function declineRequest(
  id: string,
  reason?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  if (requestState(s, row) !== "open")
    return fail("invalid_state", "This request is no longer open.");
  const note = reason?.trim();
  if (note && note.length > REASON_MAX)
    return fail(
      "invalid_input",
      `Keep the reason to ${REASON_MAX} characters.`,
    );
  const declined = await setMyCandidate(s, row, "waiting", {
    state: "declined",
    note: note || null,
  });
  return declined
    ? ok
    : fail("invalid_state", "This request is no longer open.");
}

/** Undo a decline while the request is still open. */
export async function undoDeclineRequest(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  if (requestState(s, row) !== "declined")
    return fail("invalid_state", "This request is no longer open.");
  const undone = await setMyCandidate(s, row, "declined", {
    state: "waiting",
    note: null,
  });
  return undone ? ok : fail("invalid_state", "This request is no longer open.");
}

/** Hide a request another owner accepted first (or the customer cancelled). */
export async function dismissRequest(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  await postgres
    .update(orderCandidates)
    .set({ dismissedAt: new Date() })
    .where(
      and(
        eq(orderCandidates.orderId, id),
        eq(orderCandidates.round, row.round),
        eq(orderCandidates.makerUserId, s.me),
      ),
    );
  return ok;
}
