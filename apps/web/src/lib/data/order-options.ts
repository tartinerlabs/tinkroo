import "server-only";
import { db as postgres } from "@web/db";
import { makerProfiles, makerStock } from "@web/db/schema/makers";
import { and, eq, isNull } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { AREAS, COLOURS, MATERIALS } from "./catalogue";
import type { OrderOptions } from "./types";

/**
 * Materials, and the colours live Makers have in stock. The same for everyone,
 * so cached; the Maker writes that change it update the "order:options" tag.
 */
export async function getOrderOptions(): Promise<OrderOptions> {
  "use cache";
  cacheLife("hours");
  cacheTag("order:options");
  const stock = await postgres
    .select({ colourIds: makerStock.colourIds })
    .from(makerStock)
    .innerJoin(makerProfiles, eq(makerProfiles.userId, makerStock.makerUserId))
    .where(
      and(
        eq(makerProfiles.acceptingJobs, true),
        isNull(makerProfiles.suspendedAt),
      ),
    );
  const colourIds = new Set(stock.flatMap((st) => st.colourIds));
  return {
    materials: MATERIALS,
    colours: Object.values(COLOURS).filter((c) => colourIds.has(c.id)),
    palette: Object.values(COLOURS),
    areas: AREAS,
  };
}
