import "server-only";
import { db as postgres } from "@web/db";
import {
  type makerPrinters,
  makerProfiles,
  type makerStock,
} from "@web/db/schema/makers";
import { orders as orderTable } from "@web/db/schema/orders";
import { and, count, eq, inArray } from "drizzle-orm";
import type { OwnerRow, PrinterRow } from "../orders/row-types";

export const MAKER_WITH = {
  printers: { orderBy: { createdAt: "asc" } },
  stock: true,
} as const;

/** Saved Makers in the shape the views use, with their collected orders counted. */
export async function toOwners(records: MakerRecord[]): Promise<OwnerRow[]> {
  const ids = records.map((m) => m.userId);
  const done = ids.length
    ? await postgres
        .select({ id: orderTable.makerUserId, n: count() })
        .from(orderTable)
        .where(
          and(
            inArray(orderTable.makerUserId, ids),
            eq(orderTable.status, "collected"),
          ),
        )
        .groupBy(orderTable.makerUserId)
    : [];
  return records.map((m) =>
    makerRow(m.userId, m, done.find((d) => d.id === m.userId)?.n ?? 0),
  );
}

export type MakerRecord = typeof makerProfiles.$inferSelect & {
  printers: (typeof makerPrinters.$inferSelect)[];
  stock: (typeof makerStock.$inferSelect)[];
};

/** The Maker's saved setup, or undefined before their first save. */
export async function loadMaker(
  userId: string,
): Promise<MakerRecord | undefined> {
  return postgres.query.makerProfiles.findFirst({
    where: { userId },
    with: {
      printers: { orderBy: { createdAt: "asc" } },
      stock: true,
    },
  });
}

/** Makes the Maker row on the first save of any setup step. */
export async function ensureMaker(userId: string) {
  await postgres.insert(makerProfiles).values({ userId }).onConflictDoNothing();
}

/** A saved printer, with its photo keys in place of photos. */
function printerFromRecord(p: MakerRecord["printers"][number]): PrinterRow {
  return {
    id: p.id,
    brand: p.brand,
    model: p.model,
    nickname: p.nickname ?? undefined,
    technology: p.technology,
    buildVolumeMm: [p.buildWidthMm, p.buildDepthMm, p.buildHeightMm],
    nozzlesMm: p.nozzlesMm ?? undefined,
    multiColour: p.multiColour,
    colourSystem: p.colourSystem ?? undefined,
    maxColours: p.maxColours ?? undefined,
    multiMaterial: p.multiMaterial ?? undefined,
    enclosed: p.enclosed ?? undefined,
    layerHeightMm:
      p.layerHeightMinMm !== null && p.layerHeightMaxMm !== null
        ? [p.layerHeightMinMm, p.layerHeightMaxMm]
        : undefined,
    photos: {
      printer: p.printerPhotoKey,
      serial: p.serialPhotoKey ?? undefined,
      print: p.printPhotoKey ?? undefined,
    },
  };
}

/** A checked printer as table columns. Its photos must already be keys. */
export const printerColumns = (p: PrinterRow) => ({
  brand: p.brand,
  model: p.model,
  nickname: p.nickname ?? null,
  technology: p.technology,
  buildWidthMm: p.buildVolumeMm[0],
  buildDepthMm: p.buildVolumeMm[1],
  buildHeightMm: p.buildVolumeMm[2],
  nozzlesMm: p.nozzlesMm ?? null,
  multiColour: p.multiColour,
  colourSystem: p.colourSystem ?? null,
  maxColours: p.maxColours ?? null,
  multiMaterial: p.multiMaterial ?? null,
  enclosed: p.enclosed ?? null,
  layerHeightMinMm: p.layerHeightMm?.[0] ?? null,
  layerHeightMaxMm: p.layerHeightMm?.[1] ?? null,
  printerPhotoKey: p.photos.printer,
  serialPhotoKey: p.photos.serial ?? null,
  printPhotoKey: p.photos.print ?? null,
});

/** The saved setup in the shape the setup checks use. */
export function makerRow(
  userId: string,
  m: MakerRecord | undefined,
  printsDone = 0,
): OwnerRow {
  return {
    userId,
    area: m?.area ?? undefined,
    postalCode: m?.postalCode ?? undefined,
    profile:
      m?.displayName && m.kind
        ? {
            displayName: m.displayName,
            kind: m.kind,
            uen: m.uen ?? undefined,
            yearsExperience: m.yearsExperience ?? undefined,
            hours: m.hours ?? undefined,
            phone: m.phone ?? undefined,
          }
        : undefined,
    printers: m?.printers.map(printerFromRecord) ?? [],
    makerSince: (m?.createdAt ?? new Date()).toISOString().slice(0, 10),
    printsDone,
    acceptingJobs: m?.acceptingJobs ?? false,
    stock:
      m?.stock.map((s) => ({
        material: s.material,
        spools: s.spools,
        colourIds: s.colourIds,
      })) ?? [],
    prices: m?.prices ?? undefined,
  };
}
