import * as privacy from "@web/lib/data/settings/privacy";
import * as z from "zod";
import { protectedProcedure, router } from "../init";

export const privacyRouter = router({
  whatOthersSee: protectedProcedure.query(() => privacy.getWhatOthersSee()),
  blockedPeople: protectedProcedure.query(() => privacy.listBlockedPeople()),
  /** The other person on an order, and whether this account blocked them. */
  orderBlock: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .query(({ input }) => privacy.getOrderBlock(input.orderId)),
  /** Blocks the other person on an order they shared. */
  block: protectedProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(({ input }) => privacy.blockUser(input.orderId)),
  unblock: protectedProcedure
    .input(z.object({ userId: z.string() }))
    .mutation(({ input }) => privacy.unblockUser(input.userId)),
  /** Also read by the web on each visit, to turn PostHog off. */
  shareUsage: protectedProcedure.query(() => privacy.getShareUsage()),
  setShareUsage: protectedProcedure
    .input(z.object({ on: z.boolean() }))
    .mutation(({ input }) => privacy.setShareUsage(input.on)),
  /** Everything we hold about them, to save or share as a file. */
  exportData: protectedProcedure.query(() => privacy.exportMyData()),
});
