import * as account from "@web/lib/data/settings/account";
import * as z from "zod";
import { protectedProcedure, router } from "../init";

export const accountRouter = router({
  get: protectedProcedure.query(() => account.getAccount()),
  /** The app's own session keeps the old name until it's fetched afresh. */
  changeName: protectedProcedure
    .input(z.object({ name: z.string() }))
    .mutation(({ input }) => account.changeName(input.name)),
  /** `photo` is an image data URL, 400 KB or smaller. */
  changePhoto: protectedProcedure
    .input(z.object({ photo: z.string() }))
    .mutation(({ input }) => account.changePhoto(input.photo)),
  devices: protectedProcedure.query(() => account.listDevices()),
  logOutDevice: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(({ input }) => account.logOutDevice(input.id)),
  logOutOtherDevices: protectedProcedure.mutation(() =>
    account.logOutOtherDevices(),
  ),
});
