import * as payments from "@web/lib/data/settings/payments";
import { z } from "zod";
import { protectedProcedure, router } from "../init";

const id = z.object({ id: z.string().min(1) });

export const paymentsRouter = router({
  cards: protectedProcedure.query(() => payments.listSavedCards()),

  /** A client secret for Stripe's form that saves a card without paying. */
  startAddingCard: protectedProcedure.mutation(() =>
    payments.startAddingCard(),
  ),

  removeCard: protectedProcedure
    .input(id)
    .mutation(({ input }) => payments.removeSavedCard(input.id)),

  receipts: protectedProcedure.query(() => payments.listReceipts()),

  /** By receipt id or order number. */
  receipt: protectedProcedure
    .input(id)
    .query(({ input }) => payments.getReceipt(input.id)),

  company: protectedProcedure.query(() => payments.getReceiptCompany()),

  /** Null takes the company off receipts. */
  setCompany: protectedProcedure
    .input(z.object({ name: z.string(), uen: z.string() }).nullable())
    .mutation(({ input }) => payments.setReceiptCompany(input)),
});
