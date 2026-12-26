// Fees and price rules. The app bundles this file, so no server imports.

import { formatSgd } from "@web/lib/format";
import { MATERIALS } from "./catalogue";
import type { LineRow } from "./orders/row-types";
import type { MakerEstimate, MakerPrices, MaterialId } from "./types";

/** Prints longer than this, per piece, add the maker's long-print rate. */
const LONG_PRINT_MINUTES = 10 * 60;

/**
 * A maker's estimate for an order from their own rates and the measured
 * grams and minutes of each piece. Unset when a line isn't measured or the
 * maker has no per-gram rate for its material. Multi-colour, urgent and bulk
 * prices aren't counted yet.
 */
export function makerEstimate(
  prices: MakerPrices,
  lines: Pick<LineRow, "material" | "quantity" | "gramsEach" | "minutesEach">[],
): MakerEstimate | undefined {
  const grams = new Map<MaterialId, number>();
  let longPrintHours = 0;
  for (const line of lines) {
    if (line.gramsEach === undefined || line.minutesEach === undefined)
      return undefined;
    if (prices.perGramCents[line.material] === undefined) return undefined;
    grams.set(
      line.material,
      (grams.get(line.material) ?? 0) + line.gramsEach * line.quantity,
    );
    if (line.minutesEach > LONG_PRINT_MINUTES)
      longPrintHours += Math.ceil(line.minutesEach / 60) * line.quantity;
  }
  const breakdown: MakerEstimate["breakdown"] = [];
  for (const [material, g] of grams) {
    const rate = prices.perGramCents[material] ?? 0;
    const name = MATERIALS.find((m) => m.id === material)?.name ?? material;
    breakdown.push({
      label: `${name}, ${Math.round(g)} g at ${formatSgd(rate)} a gram`,
      cents: Math.round(g * rate),
    });
  }
  if (prices.setupFeeCents > 0)
    breakdown.push({ label: "Setup fee", cents: prices.setupFeeCents });
  if (longPrintHours > 0 && prices.longPrintPerHourCents > 0)
    breakdown.push({
      label: "Prints over 10 hours",
      cents: longPrintHours * prices.longPrintPerHourCents,
    });
  const sum = breakdown.reduce((total, b) => total + b.cents, 0);
  if (sum < prices.minOrderCents)
    breakdown.push({
      label: "Minimum order",
      cents: prices.minOrderCents - sum,
    });
  const cents = Math.max(sum, prices.minOrderCents);
  return {
    cents,
    // In whole cents, so 1.15 × an exact dollar amount doesn't round up a dollar
    lowCents: Math.floor((cents * 85) / 10_000) * 100,
    highCents: Math.ceil((cents * 115) / 10_000) * 100,
    breakdown,
  };
}

/** Tinkroo's fee on every paid order, in cents, paid by the customer. */
export const SERVICE_FEE_CENTS = 50;

/**
 * Tinkroo's commission on the Maker's total, in percent, taken from the
 * Maker's share. With the service fee it covers Stripe's fees, which Tinkroo
 * pays on every destination charge.
 */
export const MAKER_COMMISSION_PERCENT = 5;

/** Tinkroo's commission on a Maker's total, in cents. */
export const commissionOn = (quoteCents: number) =>
  Math.round((quoteCents * MAKER_COMMISSION_PERCENT) / 100);
