import "server-only";
import { db } from "@web/db";
import { customerProfiles } from "@web/db/schema/customers";
import { userSettings } from "@web/db/schema/settings";
import { eq } from "drizzle-orm";
import { COLOURS, POSTAL_SECTOR_AREA } from "../mock-store";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import { type ActionResult, MATERIAL_IDS, type MaterialId } from "../types";
import { TRAVEL_KM } from "./choices";

export type OrderingSettings = {
  /** Unset until they give one. */
  pickup: { postalCode: string; area: string } | null;
  /** Null for any distance. */
  travelKm: number | null;
  /** Null for no preference. */
  usualMaterial: MaterialId | null;
  usualColourId: string | null;
  askOtherMakers: boolean;
};

export type OrderingChanges = Partial<Omit<OrderingSettings, "pickup">>;

export async function getOrderingSettings(): Promise<OrderingSettings> {
  const user = await signedInUser();
  const [[settings], [profile]] = await Promise.all([
    db
      .select({
        travelKm: userSettings.travelKm,
        usualMaterial: userSettings.usualMaterial,
        usualColourId: userSettings.usualColourId,
        askOtherMakers: userSettings.askOtherMakers,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, user.id)),
    db
      .select({ postalCode: customerProfiles.postalCode })
      .from(customerProfiles)
      .where(eq(customerProfiles.userId, user.id)),
  ]);
  const postalCode = profile?.postalCode;
  const area = postalCode && POSTAL_SECTOR_AREA[postalCode.slice(0, 2)];
  return {
    pickup: postalCode && area ? { postalCode, area } : null,
    travelKm: settings?.travelKm ?? null,
    usualMaterial: settings?.usualMaterial ?? null,
    usualColourId: settings?.usualColourId ?? null,
    askOtherMakers: settings?.askOtherMakers ?? false,
  };
}

export async function updateOrderingSettings(
  changes: OrderingChanges,
): Promise<ActionResult> {
  const user = await signedInUser();
  const { travelKm, usualMaterial, usualColourId, askOtherMakers } = changes;
  if (
    (travelKm && !TRAVEL_KM.includes(travelKm)) ||
    travelKm === 0 ||
    (usualMaterial && !MATERIAL_IDS.includes(usualMaterial)) ||
    (usualColourId && !Object.hasOwn(COLOURS, usualColourId)) ||
    (askOtherMakers !== undefined && typeof askOtherMakers !== "boolean")
  )
    return fail("invalid_input", "Pick one of the choices on offer.");
  const set = {
    travelKm,
    usualMaterial,
    usualColourId,
    askOtherMakers,
    updatedAt: new Date(),
  };
  await db
    .insert(userSettings)
    .values({ userId: user.id, ...set })
    .onConflictDoUpdate({ target: userSettings.userId, set });
  return ok;
}
