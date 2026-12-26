import "server-only";
import { db as postgres } from "@web/db";
import { customerProfiles } from "@web/db/schema/customers";
import {
  orderCandidates,
  orderEvents,
  orderLines,
  orders as orderTable,
} from "@web/db/schema/orders";
import { userSettings } from "@web/db/schema/settings";
import { notify, type Push } from "@web/lib/push";
// biome-ignore lint/suspicious/noImportCycles: on purpose, the timer calls expireRequests, which can start a new round and its timer
import { expireRequest } from "@web/workflows/expire-request";
import { and, eq, inArray, lte, type SQL, sql } from "drizzle-orm";
import { after } from "next/server";
import { start } from "workflow/api";
import { isMeasured, measuredOrderLines } from "../customer/measures";
import { areaFor } from "../postal";
import { hasAskedOthers } from "../settings/matching";
import { DAY_MS, plural } from "../time";
import type { NearbyMakers, OrderStatus } from "../types";
import { estimateFor, nearbyMakers } from "./matching";
import type { LineRow, OrderRow } from "./row-types";
import {
  alreadyAsked,
  emptySnapshot,
  loadOrders,
  orderRow,
  type Snapshot,
} from "./rows";
import { setStatus } from "./transitions";

/**
 * Requests nobody accepted in 24 h go to other Makers if the customer chose
 * that, and otherwise become Expired. Runs when each one's time is up
 * (workflows/expire-request.ts) for that order only, and on every read for all
 * of them. Safe by several at once. Whoever is looking may not be the
 * customer: everything here is done for the order's own customer.
 */
export async function expireRequests(orderId?: string) {
  const due = await postgres
    .select({
      id: orderTable.id,
      customerId: orderTable.customerUserId,
      askOthers: userSettings.askOtherMakers,
      postalCode: customerProfiles.postalCode,
    })
    .from(orderTable)
    .leftJoin(userSettings, eq(userSettings.userId, orderTable.customerUserId))
    .leftJoin(
      customerProfiles,
      eq(customerProfiles.userId, orderTable.customerUserId),
    )
    .where(
      and(
        eq(orderTable.status, "requested"),
        lte(orderTable.expiresAt, new Date()),
        orderId === undefined ? undefined : eq(orderTable.id, orderId),
      ),
    );
  if (due.length === 0) return;
  await Promise.all(
    due.map(async ({ id, customerId, askOthers, postalCode }) => {
      if (!askOthers || !postalCode) return;
      try {
        await askOtherMakers(id, customerId, postalCode);
      } catch (error) {
        // It expires as usual below
        console.error("[orders] couldn't ask other Makers", { id }, error);
      }
    }),
  );
  const expired = await postgres.transaction(async (tx) => {
    const expired = await tx
      .update(orderTable)
      .set({ status: "expired", updatedAt: sql`${orderTable.expiresAt}` })
      .where(
        and(
          inArray(
            orderTable.id,
            due.map((o) => o.id),
          ),
          // One just sent to other Makers has a new expiry
          eq(orderTable.status, "requested"),
          lte(orderTable.expiresAt, new Date()),
        ),
      )
      .returning({
        id: orderTable.id,
        at: orderTable.expiresAt,
        round: orderTable.round,
        customerId: orderTable.customerUserId,
        title: orderTable.title,
      });
    if (expired.length === 0) return [];
    await tx.insert(orderEvents).values(
      expired.map((e) => ({
        orderId: e.id,
        status: "expired" as const,
        at: e.at ?? new Date(),
      })),
    );
    for (const e of expired)
      await tx
        .update(orderCandidates)
        .set({ state: "expired" })
        .where(
          and(
            eq(orderCandidates.orderId, e.id),
            eq(orderCandidates.round, e.round),
            inArray(orderCandidates.state, ["waiting", "declined"]),
          ),
        );
    return expired;
  });
  for (const e of expired)
    notify([e.customerId], {
      kind: "requestEnded",
      title: `No Maker accepted your request · ${e.title}`,
      body: "The request stopped after 24 hours. You can select other Makers.",
      url: `/orders/${e.id}`,
    });
}

/**
 * Sends a request nobody accepted to the next nearest Makers who can print
 * it, once per order. False when it didn't go out.
 */
async function askOtherMakers(
  id: string,
  customerId: string,
  postalCode: string,
) {
  const area = areaFor(postalCode);
  const [order] = await loadOrders(customerId, id);
  if (!area || !order) return false;
  const row = orderRow(order);
  if (hasAskedOthers(row.round, row.events)) return false;
  const s = emptySnapshot(customerId);
  const lines = await measuredOrderLines(customerId, row.lines);
  const nearby = await nearbyMakers(
    s,
    customerId,
    lines,
    alreadyAsked(row),
    postalCode,
  );
  const makerIds = nearby.eligible.slice(0, MAX_MAKERS_FIRST).map((m) => m.id);
  if (makerIds.length === 0) return false;
  const sent = await sendRound(
    s,
    row,
    ["requested"],
    { lines, makerIds, area, nearby },
    lte(orderTable.expiresAt, new Date()),
  );
  // Another read got there first
  if (!sent) return false;
  notify([customerId], {
    kind: "requestEnded",
    title: `We sent your request to other Makers · ${row.title}`,
    body: `No Maker accepted it in 24 hours. We sent it to ${plural(makerIds.length, "more Maker")}.`,
    url: `/orders/${id}`,
  });
  notify(makerIds, newRequestPush(id, row.lines.length, area));
  return true;
}

/** Most owners a customer can choose for a new request, and when choosing again. */
export const MAX_MAKERS_FIRST = 3;

export const newRequestPush = (
  id: string,
  models: number,
  area: string,
): Push => ({
  kind: "newRequest",
  title: `New print request in ${area}`,
  body: `The request has ${plural(models, "model")}. If you can do this work, accept the request in less than 24 hours.`,
  url: `/jobs/request/${id}`,
});

/** Expires this request on time. Without it, the next read does. */
export function expireLater(id: string, expiresAt: Date) {
  after(() =>
    start(expireRequest, [expiresAt, id]).catch((error) =>
      console.error("[orders] couldn't start the expiry timer", error),
    ),
  );
}

/**
 * Starts the order's next round with these Makers. False if someone changed
 * the order first: only one caller can start each round.
 */
export async function sendRound(
  s: Snapshot,
  row: OrderRow,
  from: OrderStatus[],
  round: {
    lines: LineRow[];
    makerIds: string[];
    area: string;
    nearby: NearbyMakers;
  },
  also?: SQL,
) {
  const { lines, makerIds, area, nearby } = round;
  const at = new Date();
  const expiresAt = new Date(at.getTime() + DAY_MS);
  const next = row.round + 1;
  const sent = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      row.id,
      from,
      "requested",
      at,
      {
        round: next,
        sentAt: at,
        expiresAt,
        pickupArea: area,
      },
      and(eq(orderTable.round, row.round), also),
    );
    if (!moved) return false;
    await tx
      .update(orderCandidates)
      .set({ state: "expired" })
      .where(
        and(
          eq(orderCandidates.orderId, row.id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    for (const [i, line] of lines.entries())
      if (line.id && isMeasured(line) && !isMeasured(row.lines[i]))
        await tx
          .update(orderLines)
          .set({ gramsEach: line.gramsEach, minutesEach: line.minutesEach })
          .where(eq(orderLines.id, line.id));
    await tx.insert(orderCandidates).values(
      makerIds.map((makerUserId) => ({
        orderId: row.id,
        round: next,
        makerUserId,
        state: "waiting" as const,
        distanceKm:
          nearby.eligible.find((m) => m.id === makerUserId)?.distanceKm ?? 0,
        estimate:
          nearby.estimateState === "ready"
            ? (estimateFor(s, makerUserId, lines) ?? null)
            : null,
      })),
    );
    return true;
  });
  if (sent) expireLater(row.id, expiresAt);
  return sent;
}
