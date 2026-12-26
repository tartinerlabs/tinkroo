import "server-only";
import { db as postgres } from "@web/db";
import { orders as orderTable } from "@web/db/schema/orders";
import { count, inArray } from "drizzle-orm";
import { io } from "next/cache";
import { cache } from "react";
import { MAKER_WITH, toOwners } from "../maker/record";
import { releaseOverdue } from "./payment-deadline";
import { expireRequests } from "./rounds";
import {
  baseSnapshot,
  chatRows,
  loadOrders,
  loadPeople,
  orderRow,
  type Snapshot,
} from "./rows";

/**
 * The signed-in person's orders (or just order `id`), everyone on them, and
 * their chats. Expired requests are swept first.
 */
export async function loadSnapshot(id?: string): Promise<Snapshot> {
  const s = await baseSnapshot();
  // The sweep reads the clock
  await io();
  await expireRequests();
  const loaded = await loadOrders(s.me, id);
  s.orders = loaded.map(orderRow);
  s.chats = loaded.flatMap(chatRows);
  releaseOverdue(s.orders);
  const makerIds = new Set([s.me]);
  const peopleIds = new Set([s.me]);
  for (const o of s.orders) {
    peopleIds.add(o.customerId);
    for (const makerId of [
      o.ownerId,
      ...o.candidates.map((c) => c.ownerId),
      ...o.askedBefore,
      ...o.releases.map((r) => r.ownerId),
    ])
      if (makerId) {
        makerIds.add(makerId);
        peopleIds.add(makerId);
      }
  }
  const customerIds = [...new Set(s.orders.map((o) => o.customerId))];
  const [people, records, counts] = await Promise.all([
    loadPeople([...peopleIds]),
    postgres.query.makerProfiles.findMany({
      where: { userId: { in: [...makerIds] } },
      with: MAKER_WITH,
    }),
    customerIds.length
      ? postgres
          .select({ id: orderTable.customerUserId, n: count() })
          .from(orderTable)
          .where(inArray(orderTable.customerUserId, customerIds))
          .groupBy(orderTable.customerUserId)
      : [],
  ]);
  s.users = people;
  s.owners = await toOwners(records);
  s.orderCounts = Object.fromEntries(counts.map((c) => [c.id, c.n]));
  return s;
}

/**
 * loadSnapshot once per request, for reads. Writes call loadSnapshot itself:
 * they read again after writing, and this would hand back what they read
 * before.
 */
export const readSnapshot = cache(loadSnapshot);
