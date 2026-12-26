import "server-only";
import {
  createRealtime,
  type RawSqlParameter,
  type RawSqlQuery,
  type RealtimeServer,
  rawSql,
  type SealedLiveQuery,
} from "@neon/realtime/server";
import { db as postgres } from "@web/db";
import {
  orderChatMessages,
  orderChats,
  orders as orderTable,
} from "@web/db/schema/orders";
import { notify } from "@web/lib/push";
import { and, desc, eq, or } from "drizzle-orm";
import { CHAT_TEXT_MAX } from "../limits";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import { blockBetween } from "../settings/privacy";
import { chatPhotoLink, photoError, storeChatPhoto } from "../storage";
import { CHAT_KEEP_MS } from "../time";
import type {
  ActionResult,
  ChatState,
  JobChat,
  OrderChat,
  OrderChatSummary,
} from "../types";
import type { ChatRow, OrderRow } from "./row-types";
import {
  displayName,
  isFromOther,
  jobRows,
  jobStatus,
  maker,
  myOrderRow,
  type Snapshot,
  userRow,
} from "./rows";
import { loadSnapshot, readSnapshot } from "./snapshot";

/** The chat with the order's owner, or with the last owner who released it. */
function customerChatRow(s: Snapshot, row: OrderRow) {
  const ownerId = row.ownerId ?? row.releases.at(-1)?.ownerId;
  return ownerId
    ? s.chats.find((c) => c.orderId === row.id && c.ownerId === ownerId)
    : undefined;
}

function customerChatInfo(
  row: OrderRow,
  chat: ChatRow | undefined,
): { state: ChatState; deletesOn?: string } {
  if (!chat || chat.deletedOn)
    return { state: "deleted", deletesOn: chat?.deletedOn };
  let state: ChatState = "open";
  let from: string | undefined;
  // A released maker's chat stays closed, even after the order moves on.
  if (
    chat.closedAt ||
    chat.ownerId !== row.ownerId ||
    row.status === "released" ||
    row.status === "cancelled"
  ) {
    state = "read_only";
    from = chat.closedAt ?? row.updatedAt;
  } else if (row.handedOverAt && row.collectedAt) {
    state = "ending";
    from =
      Date.parse(row.handedOverAt) > Date.parse(row.collectedAt)
        ? row.handedOverAt
        : row.collectedAt;
  }
  if (!from || chat.disputeOpen) return { state };
  const deletesOn = new Date(Date.parse(from) + CHAT_KEEP_MS).toISOString();
  if (Date.parse(deletesOn) <= Date.now())
    return { state: "deleted", deletesOn };
  return { state, deletesOn };
}

export function customerChatSummary(
  s: Snapshot,
  row: OrderRow,
): OrderChatSummary | undefined {
  const chat = customerChatRow(s, row);
  if (!chat) return undefined;
  const { state, deletesOn } = customerChatInfo(row, chat);
  // Only an open or ending chat can be opened from the app, and so read.
  const unread =
    state === "deleted" || state === "read_only"
      ? 0
      : chat.messages.filter(
          (m) =>
            isFromOther(s, m.authorId) &&
            (!chat.customerLastReadAt ||
              Date.parse(m.at) > Date.parse(chat.customerLastReadAt)),
        ).length;
  return { state, unread, deletesOn };
}

/** The order's chat. Reading it doesn't mark anything read: see markOrderChatRead. */
export async function getMyOrderChat(id: string): Promise<OrderChat | null> {
  const s = await readSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return null;
  const chat = customerChatRow(s, row);
  const { state, deletesOn } = customerChatInfo(row, chat);
  if (!chat || state === "deleted")
    return { orderId: id, state: "deleted", messages: [], deletesOn };
  const firstUnreadId = chat.messages.find(
    (m) =>
      isFromOther(s, m.authorId) &&
      (!chat.customerLastReadAt ||
        Date.parse(m.at) > Date.parse(chat.customerLastReadAt)),
  )?.id;
  return {
    orderId: id,
    state,
    deletesOn,
    firstUnreadId,
    messages: await Promise.all(
      chat.messages.map(async (m) => ({
        id: m.id,
        kind:
          m.authorId === "system"
            ? "system"
            : m.authorId === s.me
              ? "mine"
              : "theirs",
        text: m.text,
        photo: m.photo && (await chatPhotoLink(m.photo)),
        at: m.at,
      })),
    ),
  };
}

/** Marks the maker's messages in the order's chat as read by its customer. */
export async function markOrderChatRead(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const chat = customerChatRow(s, row);
  const { state } = customerChatInfo(row, chat);
  if (!chat || state === "deleted") return ok;
  await postgres
    .update(orderChats)
    .set({ customerLastReadAt: new Date() })
    .where(
      and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, chat.ownerId)),
    );
  return ok;
}

/** Sends a message, a photo (an image data URL) or both to the order's maker. */
export async function sendOrderMessage(
  id: string,
  text = "",
  photo?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const chat = customerChatRow(s, row);
  const { state } = customerChatInfo(row, chat);
  if (!chat || state === "read_only" || state === "deleted")
    return fail("read_only", "Messages are closed for this order.");
  if (!text.trim() && !photo)
    return fail("invalid_input", "Write a message or add a photo.");
  if (text.trim().length > CHAT_TEXT_MAX)
    return fail(
      "invalid_input",
      `Keep the message to ${CHAT_TEXT_MAX} characters.`,
    );
  const badPhoto = photo && photoError(photo);
  if (badPhoto) return fail("invalid_input", badPhoto);
  const blocked = await blockBetween(s.me, chat.ownerId);
  if (blocked)
    return fail(
      "read_only",
      blocked === "mine"
        ? "You blocked this person. Unblock them to send a message."
        : "Messages are closed for this order.",
    );
  const photoKey = photo ? await storeChatPhoto(id, chat.ownerId, photo) : null;
  const at = new Date();
  await postgres.transaction(async (tx) => {
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: chat.ownerId,
      authorUserId: s.me,
      text: text.trim() || null,
      photoKey,
      createdAt: at,
    });
    await tx
      .update(orderChats)
      .set({ customerLastReadAt: at })
      .where(
        and(
          eq(orderChats.orderId, id),
          eq(orderChats.makerUserId, chat.ownerId),
        ),
      );
  });
  notify([chat.ownerId], {
    kind: "customerMessage",
    title: `${userRow(s, s.me).firstName} · ${row.title}`,
    body: text.trim() || "This message has a photo.",
    url: `/jobs/chat/${id}`,
  });
  return ok;
}

export function chatRow(s: Snapshot, orderId: string) {
  return s.chats.find((c) => c.orderId === orderId && c.ownerId === s.me);
}

export function chatInfo(
  s: Snapshot,
  row: OrderRow,
  chat: ChatRow | undefined,
): { state: ChatState; deletesOn?: string } {
  if (!chat || chat.deletedOn)
    return { state: "deleted", deletesOn: chat?.deletedOn };
  const status = jobStatus(s, row);
  let state: ChatState = "open";
  let from: string | undefined;
  if (status === "released" || status === "cancelled") {
    state = "read_only";
    from = chat.closedAt ?? row.updatedAt;
  } else if (row.handedOverAt && row.collectedAt) {
    state = "ending";
    from = [row.handedOverAt, row.collectedAt].sort().at(-1);
  }
  if (!from || chat.disputeOpen) return { state };
  const deletesOn = new Date(Date.parse(from) + CHAT_KEEP_MS).toISOString();
  if (Date.parse(deletesOn) <= Date.now())
    return { state: "deleted", deletesOn };
  return { state, deletesOn };
}

export function unreadCount(s: Snapshot, chat: ChatRow | undefined) {
  if (!chat || chat.deletedOn) return 0;
  return chat.messages.filter(
    (m) =>
      isFromOther(s, m.authorId) &&
      (!chat.ownerLastReadAt || m.at > chat.ownerLastReadAt),
  ).length;
}

/** The job's chat. Reading it doesn't mark anything read: see markJobChatRead. */
export async function getJobChat(id: string): Promise<JobChat | null> {
  const s = await readSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return null;
  const chat = chatRow(s, id);
  const { state, deletesOn } = chatInfo(s, row, chat);
  const customer = userRow(s, row.customerId);
  const deleted = state === "deleted" || !chat;
  const messages = deleted
    ? []
    : await Promise.all(
        chat.messages.map(async (m) => ({
          id: m.id,
          kind:
            m.authorId === "system"
              ? ("system" as const)
              : m.authorId === s.me
                ? ("mine" as const)
                : ("theirs" as const),
          text: m.text,
          photo: m.photo && (await chatPhotoLink(m.photo)),
          at: m.at,
        })),
      );
  const firstUnreadId = deleted
    ? undefined
    : chat.messages.find(
        (m) =>
          isFromOther(s, m.authorId) &&
          (!chat.ownerLastReadAt || m.at > chat.ownerLastReadAt),
      )?.id;
  return {
    jobId: id,
    state,
    messages,
    firstUnreadId,
    deletesOn,
    disputeOpen: chat?.disputeOpen ?? false,
    customer: {
      id: customer.id,
      name: displayName(customer),
      firstName: customer.firstName,
      initials: customer.initials,
    },
  };
}

/** Marks the customer's messages in the job's chat as read by this Maker. */
export async function markJobChatRead(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return fail("not_found", "Job not found.");
  const chat = chatRow(s, id);
  const { state } = chatInfo(s, row, chat);
  if (!chat || state === "deleted") return ok;
  await postgres
    .update(orderChats)
    .set({ makerLastReadAt: new Date() })
    .where(and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, s.me)));
  return ok;
}

let realtime: RealtimeServer<RawSqlQuery<unknown>> | undefined;

/**
 * Seals a live query whose one row changes whenever a message arrives in
 * order `id`'s chat, for its customer or Maker. The chat screens reload the
 * chat when it does, so photos, read marks and states stay as they are.
 * Null where Realtime isn't set up: the screens then refresh as before.
 */
export async function sealChatSignal(
  id: string,
): Promise<SealedLiveQuery<{ id: string }> | null> {
  const secret = process.env.NEON_REALTIME_SECRET;
  if (!secret) return null;
  const { id: me } = await signedInUser();
  realtime ??= createRealtime({
    secret,
    db: new URL(process.env.DATABASE_URL ?? "").pathname.slice(1),
  });
  // Drizzle writes the SQL; Realtime's Drizzle adapter doesn't support
  // drizzle-orm 1.0 yet. The join keeps it live: someone no longer on the
  // order stops seeing it.
  const query = postgres
    .select({ id: orderChatMessages.id })
    .from(orderChatMessages)
    .innerJoin(orderTable, eq(orderTable.id, orderChatMessages.orderId))
    .where(
      and(
        eq(orderChatMessages.orderId, id),
        or(
          eq(orderChatMessages.makerUserId, me),
          eq(orderTable.customerUserId, me),
        ),
      ),
    )
    .orderBy(desc(orderChatMessages.createdAt), desc(orderChatMessages.id))
    .limit(1)
    .toSQL();
  return realtime.seal({
    query: rawSql<{ id: string }>(query.sql, query.params as RawSqlParameter[]),
  });
}

export async function sendChatMessage(
  id: string,
  text: string,
  photo?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return fail("not_found", "Job not found.");
  const chat = chatRow(s, id);
  const { state } = chatInfo(s, row, chat);
  if (!chat || state === "read_only" || state === "deleted")
    return fail("read_only", "Messages are closed for this order.");
  if (!text.trim() && !photo)
    return fail("invalid_input", "Write a message or add a photo.");
  if (text.trim().length > CHAT_TEXT_MAX)
    return fail(
      "invalid_input",
      `Keep the message to ${CHAT_TEXT_MAX} characters.`,
    );
  const badPhoto = photo && photoError(photo);
  if (badPhoto) return fail("invalid_input", badPhoto);
  const blocked = await blockBetween(s.me, row.customerId);
  if (blocked)
    return fail(
      "read_only",
      blocked === "mine"
        ? "You blocked this person. Unblock them to send a message."
        : "Messages are closed for this order.",
    );
  const photoKey = photo ? await storeChatPhoto(id, s.me, photo) : null;
  const at = new Date();
  await postgres.transaction(async (tx) => {
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: s.me,
      authorUserId: s.me,
      text: text.trim() || null,
      photoKey,
      createdAt: at,
    });
    await tx
      .update(orderChats)
      .set({ makerLastReadAt: at })
      .where(and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, s.me)));
  });
  notify([row.customerId], {
    kind: "makerMessage",
    title: `${maker(s, s.me, 0).displayName} · ${row.title}`,
    body: text.trim() || "This message has a photo.",
    url: `/orders/chat/${id}`,
  });
  return ok;
}
