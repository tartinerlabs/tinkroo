import "server-only";
import { db as postgres } from "@web/db";
import { customerProfiles } from "@web/db/schema/customers";
import { distanceKm, locatePostalCode, type Point } from "@web/lib/geocode";
import { POSTAL_SECTOR_AREA } from "./catalogue";
import { fail } from "./result";
import { signedInUser } from "./session";
import type { ActionResult } from "./types";

/** How far a Maker's pickup postal code is from a point, or null if unknown. */
export async function makerDistance(postalCode: string | null, from: Point) {
  const to = postalCode ? await locatePostalCode(postalCode) : null;
  return to ? distanceKm(from, to) : null;
}

/**
 * Area shown to customers for a postal code, or null if it isn't one we cover
 * or Google can't find it.
 */
export async function getAreaForPostalCode(
  postalCode: string,
): Promise<string | null> {
  await signedInUser();
  const area = areaFor(postalCode);
  return area && (await locatePostalCode(postalCode)) ? area : null;
}

export function areaFor(postalCode: string) {
  if (!/^\d{6}$/.test(postalCode)) return null;
  return POSTAL_SECTOR_AREA[postalCode.slice(0, 2)] ?? null;
}

/** Keeps the pickup postal code in the account. Returns its area. */
export async function setPickupPostalCode(
  postalCode: string,
): Promise<ActionResult<{ area: string }>> {
  const user = await signedInUser();
  const code = postalCode.trim();
  const area = areaFor(code);
  if (!area || !(await locatePostalCode(code)))
    return fail("invalid_input", "Enter your 6-digit postal code.");
  await postgres
    .insert(customerProfiles)
    .values({ userId: user.id, postalCode: code })
    .onConflictDoUpdate({
      target: customerProfiles.userId,
      set: { postalCode: code },
    });
  return { ok: true, data: { area } };
}
