import "server-only";
import { db as postgres } from "@web/db";
import type { LineRow } from "../orders/row-types";
import type { LineMeasure, MaterialId, NearbyMakers } from "../types";

/** Order lines carry their measurements; one without can't be estimated. */
export const measuredState = (
  lines: LineRow[],
): NearbyMakers["estimateState"] =>
  lines.every(isMeasured) ? "ready" : "unavailable";

/** A cart line's measurement, as the customer sees it. Unset with no file. */
export function lineMeasure(row: {
  fileKey: string | null;
  measureState: "measuring" | "done" | "failed" | null;
  gramsEach: number | null;
  minutesEach: number | null;
}): LineMeasure | undefined {
  if (!row.fileKey) return undefined;
  if (
    row.measureState === "done" &&
    row.gramsEach !== null &&
    row.minutesEach !== null
  )
    return {
      state: "done",
      gramsEach: row.gramsEach,
      minutesEach: row.minutesEach,
    };
  // A file added before measuring started counts as not measured
  return { state: row.measureState === "measuring" ? "measuring" : "failed" };
}

/**
 * Each line's measurement, from this customer's cart line with the same file
 * in the same material. Unset when there is no such line.
 */
async function cartMeasures(
  userId: string,
  lines: { fileKey?: string; material: MaterialId }[],
): Promise<(LineMeasure | undefined)[]> {
  const keys = lines.flatMap((l) => (l.fileKey ? [l.fileKey] : []));
  const rows =
    keys.length === 0
      ? []
      : await postgres.query.customerCartLines.findMany({
          where: { userId, fileKey: { in: keys } },
        });
  return lines.map((l) => {
    const row = rows.find(
      (r) => r.fileKey === l.fileKey && r.material === l.material,
    );
    return row && lineMeasure(row);
  });
}

function measuresState(
  measures: (LineMeasure | undefined)[],
): NearbyMakers["estimateState"] {
  if (measures.some((m) => !m || m.state === "failed")) return "unavailable";
  return measures.some((m) => m?.state === "measuring") ? "measuring" : "ready";
}

export const isMeasured = (l: LineRow) =>
  l.gramsEach !== undefined && l.minutesEach !== undefined;

/**
 * An order's lines. One sent before its measurement finished takes it from
 * the cart, if the line is still there and measured now.
 */
export async function measuredOrderLines(userId: string, lines: LineRow[]) {
  if (lines.every(isMeasured)) return lines;
  const measured = await measuredLines(userId, lines);
  return lines.map((l, i) => (isMeasured(l) ? l : measured.lines[i]));
}

/** The lines with Tinkroo's measurements in place of whatever was sent. */
export async function measuredLines(userId: string, lines: LineRow[]) {
  const measures = await cartMeasures(
    userId,
    lines.map((l) => ({
      fileKey: l.files[0]?.storageKey,
      material: l.material,
    })),
  );
  return {
    state: measuresState(measures),
    lines: lines.map((l, i) => {
      const m = measures[i];
      return {
        ...l,
        gramsEach: m?.state === "done" ? m.gramsEach : undefined,
        minutesEach: m?.state === "done" ? m.minutesEach : undefined,
      };
    }),
  };
}
