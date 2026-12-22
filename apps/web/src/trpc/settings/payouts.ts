import * as payouts from "@web/lib/data/settings/payouts";
import { PAYOUT_SCHEDULES } from "@web/lib/payouts";
import { z } from "zod";
import { protectedProcedure, router } from "../init";

export const payoutsRouter = router({
  get: protectedProcedure.query(() => payouts.getPayoutSettings()),

  /** Read from Stripe: slower, and can fail on its own. */
  account: protectedProcedure.query(() => payouts.getPayoutAccount()),

  setSchedule: protectedProcedure
    .input(z.object({ every: z.enum(PAYOUT_SCHEDULES) }))
    .mutation(({ input }) => payouts.changePayoutSchedule(input.every)),

  /** One per month, newest first, with a line per job. */
  statements: protectedProcedure.query(() => payouts.listStatements()),
});
