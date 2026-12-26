import "server-only";
import { db as postgres } from "@web/db";
import { orders as orderTable } from "@web/db/schema/orders";
import { blockedUsers, userSettings } from "@web/db/schema/settings";
import { locatePostalCode } from "@web/lib/geocode";
import { and, count, eq, inArray, isNull, or } from "drizzle-orm";
import { COLOURS, MATERIALS } from "../catalogue";
import { measuredState } from "../customer/measures";
import { MAKER_WITH } from "../maker/record";
import { makerDistance } from "../postal";
import { makerEstimate } from "../pricing";
import { matchMaker } from "../settings/matching";
import type { NearbyMakers, PriceEstimate } from "../types";
import type { LineRow, OwnerRow } from "./row-types";
import {
  lineCheck,
  maker,
  ownerRow,
  type Snapshot,
  totals,
  withMakers,
} from "./rows";

/** Why this owner can't print every line, in the customer's words. */
function customerReason(lines: LineRow[], owner: OwnerRow) {
  for (const line of lines) {
    const check = lineCheck(line, owner);
    const material =
      MATERIALS.find((m) => m.id === line.material)?.name ?? line.material;
    if (!check.fits) return `${line.name} too big for printer`;
    if (!check.inStock) {
      const hasMaterial = owner.stock.some(
        (st) => st.material === line.material && st.colourIds.length > 0,
      );
      return hasMaterial
        ? `No ${material} ${COLOURS[line.colourId]?.name ?? line.colourId}`
        : `No ${material}`;
    }
  }
  return undefined;
}

/** Everyone this person blocked, or who blocked them. */
async function blockedWith(userId: string) {
  const rows = await postgres
    .select()
    .from(blockedUsers)
    .where(
      or(
        eq(blockedUsers.userId, userId),
        eq(blockedUsers.blockedUserId, userId),
      ),
    );
  return new Set(
    rows.map((b) => (b.userId === userId ? b.blockedUserId : b.userId)),
  );
}

/** How many jobs each of these Makers accepted and hasn't finished. */
async function countOpenJobs(makerIds: string[]) {
  if (makerIds.length === 0) return new Map<string | null, number>();
  const rows = await postgres
    .select({ id: orderTable.makerUserId, n: count() })
    .from(orderTable)
    .where(
      and(
        inArray(orderTable.makerUserId, makerIds),
        inArray(orderTable.status, ["accepted", "printing", "ready"]),
        // Handed over: only the customer's confirmation is left
        isNull(orderTable.handedOverAt),
      ),
    )
    .groupBy(orderTable.makerUserId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

/**
 * Live Makers (taking requests, not suspended, payouts on) for this customer,
 * nearest first, never the customer themself. Makers hidden by their own
 * settings or by a block are left out without a word.
 */
export async function nearbyMakers(
  s: Snapshot,
  customerId: string,
  lines: LineRow[],
  exclude: string[],
  postalCode: string,
  estimateState: NearbyMakers["estimateState"] = measuredState(lines),
): Promise<NearbyMakers> {
  const from = await locatePostalCode(postalCode);
  if (!from) throw new Error("Pickup postal code not found");
  const records = await postgres.query.makerProfiles.findMany({
    where: {
      acceptingJobs: true,
      suspendedAt: { isNull: true },
      payoutsStatus: "active",
      userId: { ne: customerId },
    },
    with: MAKER_WITH,
  });
  const live = records.filter(
    (m) => m.printers.length > 0 && !exclude.includes(m.userId),
  );
  await withMakers(s, live);
  const [distances, [customer], blocked, openJobs] = await Promise.all([
    Promise.all(live.map((m) => makerDistance(m.postalCode, from))),
    postgres
      .select({ travelKm: userSettings.travelKm })
      .from(userSettings)
      .where(eq(userSettings.userId, customerId)),
    blockedWith(customerId),
    countOpenJobs(live.filter((m) => m.maxJobs !== null).map((m) => m.userId)),
  ]);
  const now = new Date();
  const travelKm = customer?.travelKm ?? null;
  const { pieces } = totals(lines);
  let canPrintFurther = false;
  const nearby = live
    .flatMap((m, i) => {
      const km = distances[i];
      // A Maker whose pickup can't be placed isn't shown
      if (km === null) return [];
      const reason = customerReason(lines, ownerRow(s, m.userId));
      const match = matchMaker(m, {
        now,
        distanceKm: km,
        pieces,
        estimateCents: estimateFor(s, m.userId, lines)?.cents,
        openJobs: openJobs.get(m.userId) ?? 0,
        isBlocked: blocked.has(m.userId),
        travelKm,
      });
      if (match === "tooFar" && !reason) canPrintFurther = true;
      return match === "offered"
        ? [{ reason, maker: maker(s, m.userId, km) }]
        : [];
    })
    .sort((a, b) => a.maker.distanceKm - b.maker.distanceKm);
  const eligible = nearby.filter((n) => !n.reason).map((n) => n.maker);
  const estimates: Record<string, PriceEstimate> = {};
  if (estimateState === "ready")
    for (const m of eligible) {
      const e = estimateFor(s, m.id, lines);
      // The customer sees the range, not the maker's rates
      if (e)
        estimates[m.id] = {
          cents: e.cents,
          lowCents: e.lowCents,
          highCents: e.highCents,
        };
    }
  return {
    eligible,
    ineligible: nearby.flatMap(({ maker, reason }) =>
      reason ? [{ maker, reason }] : [],
    ),
    estimateState,
    estimates: estimateState === "ready" ? estimates : undefined,
    onlyBeyondKm:
      eligible.length === 0 && canPrintFurther
        ? (travelKm ?? undefined)
        : undefined,
  };
}

/** This maker's estimate for the lines, if they have prices and every line is measured. */
export function estimateFor(s: Snapshot, ownerId: string, lines: LineRow[]) {
  const prices = ownerRow(s, ownerId).prices;
  return prices && makerEstimate(prices, lines);
}
