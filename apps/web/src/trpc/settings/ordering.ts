import {
  getOrderingSettings,
  updateOrderingSettings,
} from "@web/lib/data/settings/ordering";
import { MATERIAL_IDS } from "@web/lib/data/types";
import * as z from "zod";
import { protectedProcedure, router } from "../init";

/** The postal code is changed with `customer.setPostalCode`. */
export const orderingRouter = router({
  get: protectedProcedure.query(() => getOrderingSettings()),

  /** Only the settings sent change. Null for no limit or no preference. */
  update: protectedProcedure
    .input(
      z.object({
        travelKm: z.number().int().nullable().optional(),
        usualMaterial: z.enum(MATERIAL_IDS).nullable().optional(),
        usualColourId: z.string().max(100).nullable().optional(),
        askOtherMakers: z.boolean().optional(),
      }),
    )
    .mutation(({ input }) => updateOrderingSettings(input)),
});
