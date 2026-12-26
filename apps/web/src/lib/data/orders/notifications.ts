import "server-only";
import { db as postgres } from "@web/db";
import { customerProfiles } from "@web/db/schema/customers";
import { formatSgd } from "@web/lib/format";
import { ok } from "../result";
import { signedInUser } from "../session";
import { iso } from "../time";
import type { ActionResult, OrderNotification, ReleaseCause } from "../types";
import type { OrderRow } from "./row-types";
import { isFromOther, ownerSummary, type Snapshot, userRow } from "./rows";
import { readSnapshot } from "./snapshot";

/** An order that came back, as the customer's notifications say it. */
const RELEASED_NEWS: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} released the order.`,
  priceDeclined: (maker) => `You declined ${maker}'s price.`,
  notPaid: () => "The time to pay ended.",
};

/** First name of the owner who accepted at `at`: one who released it later, else the current owner. */
function acceptedBy(s: Snapshot, row: OrderRow, at: string) {
  const ownerId =
    row.releases.find((r) => r.acceptedAt === at)?.ownerId ?? row.ownerId;
  return ownerId ? userRow(s, ownerId).firstName : "A Maker";
}

/**
 * The customer's notifications, newest first, derived from their orders'
 * events and the photos their makers sent. Read once they opened the list
 * after it happened (or, for a photo, opened the chat).
 */
export async function listMyNotifications(): Promise<OrderNotification[]> {
  const s = await readSnapshot();
  const profile = await postgres.query.customerProfiles.findFirst({
    where: { userId: s.me },
  });
  const readAt = iso(profile?.notificationsReadAt);
  const seen = (at: string, since?: string) =>
    !!since && Date.parse(at) <= Date.parse(since);
  const items: OrderNotification[] = [];
  for (const row of s.orders) {
    if (row.customerId !== s.me || row.status === "cancelled") continue;
    const add = (
      kind: OrderNotification["kind"],
      key: string,
      text: string,
      at: string,
      read = seen(at, readAt),
    ) =>
      items.push({
        id: `${row.id}-${kind}-${key}`,
        kind,
        orderId: row.id,
        code: row.id,
        text,
        at,
        read,
      });
    for (const e of row.events) {
      if (e.status === "accepted") {
        const name = acceptedBy(s, row, e.at);
        // A released owner's total is gone; only the current owner's shows.
        const isCurrent =
          !!row.ownerId && !row.releases.some((r) => r.acceptedAt === e.at);
        add(
          "accepted",
          e.at,
          isCurrent && row.quote
            ? `${name} accepted, total ${formatSgd(row.quote.totalCents)}`
            : `${name} accepted your request`,
          e.at,
        );
      } else if (e.status === "ready" && row.ownerId) {
        const owner = ownerSummary(s, row.ownerId);
        add(
          "ready",
          e.at,
          `Ready to collect from ${userRow(s, row.ownerId).firstName} in ${owner.area}`,
          e.at,
        );
      } else if (e.status === "expired") {
        add(
          "expired",
          e.at,
          "No one accepted in 24 h. Choose other Makers.",
          e.at,
        );
      } else if (e.status === "released") {
        const release = row.releases.find((r) => r.at === e.at);
        const name = release
          ? userRow(s, release.ownerId).firstName
          : "Your Maker";
        add(
          "released",
          e.at,
          `${RELEASED_NEWS[release?.cause ?? "makerReleased"](name)} Choose other Makers.`,
          e.at,
        );
      }
    }
    for (const chat of s.chats) {
      if (chat.orderId !== row.id || chat.deletedOn) continue;
      for (const m of chat.messages)
        if (m.photo && isFromOther(s, m.authorId))
          add(
            "photo",
            m.id,
            `${userRow(s, m.authorId).firstName} sent a photo`,
            m.at,
            seen(m.at, readAt) || seen(m.at, chat.customerLastReadAt),
          );
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Marks every notification so far as read. */
export async function markNotificationsRead(): Promise<ActionResult> {
  const user = await signedInUser();
  const now = new Date();
  await postgres
    .insert(customerProfiles)
    .values({ userId: user.id, notificationsReadAt: now })
    .onConflictDoUpdate({
      target: customerProfiles.userId,
      set: { notificationsReadAt: now },
    });
  return ok;
}
