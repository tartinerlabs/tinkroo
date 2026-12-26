import { getOnboarding } from "@web/lib/data/maker/setup";
import {
  getRequestSettings,
  setBreak,
  updateRequestSettings,
} from "@web/lib/data/settings/requests";
import * as z from "zod";
import { protectedProcedure, router } from "../init";

const choice = z.number().int().nullable().optional();

/** Taking new requests is turned on and off with `maker.setAcceptingJobs`. */
export const requestsRouter = router({
  /** Null for an account that hasn't started its Maker setup. */
  get: protectedProcedure.query(async () => {
    const [settings, { canGoLive }] = await Promise.all([
      getRequestSettings(),
      getOnboarding(),
    ]);
    return settings && { ...settings, canGoLive };
  }),

  /** Only the settings sent change. Null for no limit or no preference. */
  update: protectedProcedure
    .input(
      z.object({
        maxJobs: choice,
        requestMaxKm: choice,
        requestMinCents: choice,
        requestMaxPieces: choice,
        firstMessage: z.string().max(500).optional(),
        usualDays: choice,
      }),
    )
    .mutation(({ input }) => updateRequestSettings(input)),

  /** Null ends the break. */
  setBreak: protectedProcedure
    .input(
      z.object({
        length: z.enum(["tomorrow", "week", "fortnight"]).nullable(),
      }),
    )
    .mutation(({ input }) => setBreak(input.length)),
});
