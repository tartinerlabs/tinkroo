/**
 * The only module pages read data through.
 *
 * Everything is in Postgres for the signed-in account: Maker setup (with
 * printer photos in the private printer-photos bucket), and orders, requests,
 * jobs and chats. The mock store now only holds fixed lists (materials,
 * colours, printer models, areas) and the row shapes the views use.
 *
 * Reads of the signed-in account's data are per-request (they read the
 * session from the request headers): pages wrap them in <Suspense>. Fixed
 * lists are static, and getOrderOptions is cached for everyone.
 */

import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db as postgres } from "@web/db";
import {
  orderLines,
  orderReleases,
  orders as orderTable,
} from "@web/db/schema/orders";
import { notify } from "@web/lib/push";
import { and, eq, isNull } from "drizzle-orm";
import { io } from "next/cache";
import { MODEL_FILE_BUCKET, MODEL_FILE_LINK_SECONDS } from "./model-files";
import { chatInfo, chatRow, unreadCount } from "./orders/chat";
import type { OrderRow } from "./orders/row-types";
import {
  byUpdated,
  displayName,
  jobRows,
  jobStatus,
  maker,
  myCandidate,
  myJobRow,
  ownerSummary,
  requestRows,
  requestState,
  type Snapshot,
  toLine,
  totals,
  userRow,
} from "./orders/rows";
import { loadSnapshot, readSnapshot } from "./orders/snapshot";
import {
  closeChat,
  lockOrder,
  postSystem,
  refundDue,
  setStatus,
  settlePayments,
  stillMine,
} from "./orders/transitions";
import { fail, ok } from "./result";
import { signedInUser } from "./session";
import { isUuid, photoStore } from "./storage";
import { DAY_MS, dayLabel, PAY_WITHIN_MS, plural, timeLabel } from "./time";
import type {
  ActionResult,
  Job,
  JobGroup,
  JobStatus,
  JobStep,
  OwnerNavCounts,
} from "./types";

// ---------- loading orders from Postgres ----------

// ---------- shaping rows for each viewer ----------

// ---------- customer view ----------

// ---------- owner view ----------

/** This owner's release of the row, if they released it. */
const myRelease = (s: Snapshot, row: OrderRow) =>
  row.releases.findLast((r) => r.ownerId === s.me);

function jobSteps(s: Snapshot, row: OrderRow, status: JobStatus): JobStep[] {
  // A released job shows this owner's own times, not a later owner's
  const release = status === "released" ? myRelease(s, row) : undefined;
  const reached: Omit<JobStep, "state">[] = release
    ? [
        { key: "accepted", label: "Accepted", at: release.acceptedAt },
        { key: "printing", label: "Printing", at: release.printingAt },
        { key: "ready", label: "Ready" },
        { key: "handed_over", label: "Handed over" },
      ]
    : [
        { key: "accepted", label: "Accepted", at: row.acceptedAt },
        { key: "printing", label: "Printing", at: row.printingAt },
        { key: "ready", label: "Ready", at: row.readyAt },
        { key: "handed_over", label: "Handed over", at: row.handedOverAt },
      ];
  const ended = status === "released" || status === "cancelled";
  const last = reached.findLastIndex((st) => st.at);
  return reached.map((st, i) => ({
    ...st,
    state: !st.at
      ? "todo"
      : i === last && !ended && st.key !== "handed_over"
        ? "current"
        : "done",
  }));
}

/** The owner's view. Never includes the collection code. */
function toJob(s: Snapshot, row: OrderRow): Job {
  const customer = userRow(s, row.customerId);
  const status = jobStatus(s, row);
  const chat = chatRow(s, row.id);
  const release = status === "released" ? myRelease(s, row) : undefined;
  const chatState = chatInfo(s, row, chat);
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    status,
    lines: row.lines.map(toLine),
    files: row.lines.flatMap((l) =>
      l.files.flatMap((f) =>
        f.id
          ? [
              {
                id: f.id,
                name: f.name,
                sizeBytes: f.sizeBytes,
                lineId: l.id,
                modelName: l.name,
              },
            ]
          : [],
      ),
    ),
    printedLineIds: [...row.printedLineIds],
    customer: {
      id: customer.id,
      name: displayName(customer),
      firstName: customer.firstName,
      initials: customer.initials,
      area: row.pickupArea,
      distanceKm: myCandidate(s, row)?.distanceKm ?? 0,
      ordersCount: s.orderCounts[customer.id] ?? 0,
    },
    acceptedAt:
      (release ? release.acceptedAt : row.acceptedAt) ?? row.createdAt,
    readyOn: row.readyOn ?? "",
    quote: !release && row.quote ? { ...row.quote } : undefined,
    paidAt: release ? undefined : row.payment?.at,
    payBy:
      status === "accepted" && !row.payment && row.acceptedAt
        ? new Date(Date.parse(row.acceptedAt) + PAY_WITHIN_MS).toISOString()
        : undefined,
    printingAt: release ? release.printingAt : row.printingAt,
    readyAt: release ? undefined : row.readyAt,
    pickupWindow: release ? undefined : row.pickupWindow,
    handedOverAt: row.handedOverAt,
    collectedAt: row.collectedAt,
    release: release && {
      reason: release.reason,
      at: release.at,
      cause: release.cause,
    },
    cancelledAt: row.cancelledAt,
    steps: jobSteps(s, row, status),
    unread: unreadCount(s, chat),
    chatState: chatState.state,
    chatDeletesOn: chatState.deletesOn,
  };
}

const GROUPS: { key: JobGroup["key"]; title: string; has: JobStatus[] }[] = [
  { key: "ready", title: "Ready to collect", has: ["ready"] },
  { key: "printing", title: "Printing", has: ["printing"] },
  { key: "accepted", title: "Accepted", has: ["accepted"] },
  { key: "collected", title: "Collected", has: ["collected"] },
  {
    key: "closed",
    title: "Released or cancelled",
    has: ["released", "cancelled"],
  },
];

/** My jobs, grouped Ready, Printing, Accepted, Collected, Released or cancelled. Empty groups left out. */
export async function listMyJobs(): Promise<JobGroup[]> {
  const s = await readSnapshot();
  const jobs = jobRows(s)
    .sort(byUpdated)
    .map((o) => toJob(s, o));
  return GROUPS.map(({ key, title, has }) => ({
    key,
    title,
    jobs: jobs.filter((j) => has.includes(j.status)),
  })).filter((g) => g.jobs.length > 0);
}

/**
 * A short-lived link to download one of a job's model files. Only the Maker
 * who has the order, while it is accepted, printing or ready.
 */
export async function getJobFileLink(
  id: string,
  fileId: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await signedInUser();
  if (!isUuid(fileId)) return fail("not_found", "This file isn't here.");
  const order = await postgres.query.orders.findFirst({
    where: {
      id,
      makerUserId: user.id,
      status: { in: ["accepted", "printing", "ready"] },
    },
    with: { lines: { with: { files: { where: { id: fileId } } } } },
  });
  const file = order?.lines.flatMap((l) => l.files)[0];
  if (!file?.storageKey)
    return fail("not_found", "You can't download this file now.");
  const url = await getSignedUrl(
    photoStore,
    new GetObjectCommand({
      Bucket: MODEL_FILE_BUCKET,
      Key: file.storageKey,
      ResponseContentDisposition: `attachment; filename="${file.name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"`,
    }),
    { expiresIn: MODEL_FILE_LINK_SECONDS },
  );
  return { ok: true, data: { url } };
}

/** A job this owner accepted (including released or cancelled ones). */
export async function getJob(id: string): Promise<Job | null> {
  const s = await readSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  return row ? toJob(s, row) : null;
}

// ---------- Maker setup: Postgres and the printer-photos bucket ----------

// ---------- Model files: the private model-files bucket ----------

export async function getOwnerNavCounts(): Promise<OwnerNavCounts> {
  const s = await readSnapshot();
  return {
    requests: requestRows(s).filter((o) => requestState(s, o) === "open")
      .length,
    activeJobs: jobRows(s).filter((o) =>
      ["accepted", "printing", "ready"].includes(jobStatus(s, o)),
    ).length,
  };
}

/** Evening pickup windows an owner can offer, starting tomorrow. */
export async function getPickupWindowOptions(): Promise<string[]> {
  const fmt = new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Singapore",
  });
  await io();
  return [1, 2, 3].map((n) => {
    const label = fmt.format(new Date(Date.now() + n * DAY_MS));
    return `${label}, ${n === 2 ? "7–10 pm" : "6–9 pm"}`;
  });
}

// ---------- writes (called only from ../actions.ts) ----------

// customer

// customer: Saved, cart and pickup postal code, kept in the account

// owner: requests

// owner: jobs

export async function startPrinting(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "accepted")
    return fail("invalid_state", "This job isn't waiting to print.");
  if (!row.payment)
    return fail("invalid_state", "The customer hasn't paid yet.");
  const at = new Date();
  const started = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      id,
      ["accepted"],
      "printing",
      at,
      { printingAt: at },
      stillMine(s),
    );
    if (moved)
      await postSystem(
        tx,
        s,
        id,
        s.me,
        `Order ${id} printing · ${dayLabel(at)}`,
        at,
      );
    return moved;
  });
  return started
    ? ok
    : fail("invalid_state", "This job isn't waiting to print.");
}

/** Tick a model off as printed (or untick it). */
export async function setLinePrinted(
  id: string,
  lineId: string,
  printed: boolean,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "accepted" && row.status !== "printing")
    return fail("invalid_state", "This job is past printing.");
  if (!row.lines.some((l) => l.id === lineId))
    return fail("invalid_input", "That model isn't in this order.");
  const at = new Date();
  const saved = await postgres.transaction(async (tx) => {
    // Recheck under the lock: a release or Ready may have landed meanwhile
    const current = await lockOrder(tx, id);
    if (
      current?.makerUserId !== s.me ||
      (current.status !== "accepted" && current.status !== "printing")
    )
      return false;
    await tx
      .update(orderLines)
      .set({ printedAt: printed ? at : null })
      .where(and(eq(orderLines.id, lineId), eq(orderLines.orderId, id)));
    await tx
      .update(orderTable)
      .set({ updatedAt: at })
      .where(eq(orderTable.id, id));
    return true;
  });
  return saved ? ok : fail("invalid_state", "This job is past printing.");
}

export async function markReady(
  id: string,
  window: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "printing")
    return fail("invalid_state", "Start printing before marking it ready.");
  if (!row.lines.every((l) => row.printedLineIds.includes(l.id)))
    return fail(
      "invalid_state",
      `Tick all ${plural(row.lines.length, "model")} as printed first.`,
    );
  const pickupWindow = window.trim();
  if (!pickupWindow) return fail("invalid_input", "Choose a pickup window.");
  const at = new Date();
  const ready = await postgres.transaction(async (tx) => {
    // Recheck under the lock, so an untick that landed meanwhile counts
    await lockOrder(tx, id);
    const [unprinted] = await tx
      .select({ id: orderLines.id })
      .from(orderLines)
      .where(and(eq(orderLines.orderId, id), isNull(orderLines.printedAt)))
      .limit(1);
    if (unprinted) return "unprinted" as const;
    const moved = await setStatus(
      tx,
      id,
      ["printing"],
      "ready",
      at,
      { pickupWindow, readyAt: at },
      stillMine(s),
    );
    if (moved)
      await postSystem(
        tx,
        s,
        id,
        s.me,
        `Order ${id} ready to collect · ${pickupWindow}`,
        at,
      );
    return moved;
  });
  if (ready === "unprinted")
    return fail(
      "invalid_state",
      `Tick all ${plural(row.lines.length, "model")} as printed first.`,
    );
  if (!ready)
    return fail("invalid_state", "Start printing before marking it ready.");
  notify([row.customerId], {
    kind: "ready",
    title: `Your print is completed · ${row.title}`,
    body: `Pickup area: ${ownerSummary(s, s.me).area}. Pickup time: ${pickupWindow}.`,
    url: `/orders/${id}`,
  });
  return ok;
}

/** Longest pickup window text. */
const WINDOW_MAX = 100;

/** Change the pickup time of a ready order, before handover. Tells the customer in chat. */
export async function changePickupWindow(
  id: string,
  window: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  const notWaiting = fail(
    "invalid_state",
    "You can change the pickup time only while the order is waiting to be collected.",
  );
  if (row.status !== "ready" || row.handedOverAt) return notWaiting;
  const next = window.trim();
  if (!next) return fail("invalid_input", "Choose a pickup window.");
  if (next.length > WINDOW_MAX)
    return fail(
      "invalid_input",
      `Keep the pickup time under ${WINDOW_MAX} characters.`,
    );
  if (next === row.pickupWindow)
    return fail("invalid_input", "That's already the pickup time.");
  const result = await postgres.transaction(async (tx) => {
    const changed = await tx
      .update(orderTable)
      .set({ pickupWindow: next })
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "ready"),
          isNull(orderTable.handedOverAt),
          stillMine(s),
        ),
      )
      .returning({ id: orderTable.id });
    if (changed.length === 0) return notWaiting;
    await postSystem(tx, s, id, s.me, `Pickup time changed · ${next}`);
    return ok;
  });
  if (result.ok)
    notify([row.customerId], {
      kind: "ready",
      title: `New pickup time · ${row.title}`,
      body: `Pickup area: ${ownerSummary(s, s.me).area}. Pickup time: ${next}.`,
      url: `/orders/${id}`,
    });
  return result;
}

/** The owner types the customer's 4-digit code; the server compares it. */
export async function confirmHandover(
  id: string,
  code: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "ready" || row.handedOverAt)
    return fail("invalid_state", "This job isn't waiting for handover.");
  if (!/^\d{4}$/.test(code.trim()))
    return fail("invalid_input", "Enter the 4-digit code.");
  if (code.trim() !== row.collectionCode)
    return fail(
      "wrong_code",
      `That code doesn't match. Ask ${userRow(s, row.customerId).firstName} to check their order page.`,
    );
  const at = new Date();
  return postgres.transaction(async (tx) => {
    const handed = await tx
      .update(orderTable)
      .set({ handedOverAt: at, updatedAt: at })
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "ready"),
          isNull(orderTable.handedOverAt),
          stillMine(s),
        ),
      )
      .returning({ id: orderTable.id });
    if (handed.length === 0)
      return fail("invalid_state", "This job isn't waiting for handover.");
    await postSystem(
      tx,
      s,
      id,
      s.me,
      `Order ${id} handed over · ${timeLabel(at)}`,
      at,
    );
    return ok;
  });
}

/** Give the whole order back to the customer, with a reason. */
export async function releaseJob(
  id: string,
  reason: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  const notReleasable = fail(
    "invalid_state",
    "Only jobs you haven't finished can be released.",
  );
  if (row.status !== "accepted" && row.status !== "printing")
    return notReleasable;
  if (!reason.trim())
    return fail("invalid_input", "Tell the customer why you're releasing it.");
  const at = new Date();
  const result = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    const moved = await setStatus(
      tx,
      id,
      ["accepted", "printing"],
      "released",
      at,
      {
        makerUserId: null,
        readyOn: null,
        quoteTotalCents: null,
        quoteNote: null,
        collectionCode: null,
        // The next owner starts their own steps
        acceptedAt: null,
        printingAt: null,
        readyAt: null,
        pickupWindow: null,
      },
      stillMine(s),
    );
    if (!moved) return notReleasable;
    await tx.insert(orderReleases).values({
      orderId: id,
      makerUserId: s.me,
      reason: reason.trim(),
      at,
      acceptedAt: current.acceptedAt,
      printingAt: current.printingAt,
    });
    await tx
      .update(orderLines)
      .set({ printedAt: null })
      .where(eq(orderLines.orderId, id));
    // Refunded in full
    await refundDue(tx, id);
    await closeChat(tx, id, s.me, at);
    await postSystem(
      tx,
      s,
      id,
      s.me,
      `You released the order · ${dayLabel(at)} ${timeLabel(at)}`,
      at,
    );
    return ok;
  });
  if (result.ok) {
    await settlePayments(id);
    notify([row.customerId], {
      kind: "requestEnded",
      title: `${maker(s, s.me, 0).displayName} cannot complete your order · ${row.title}`,
      body: "You can select a different Maker.",
      url: `/orders/${id}`,
    });
  }
  return result;
}

// owner: profile and onboarding
