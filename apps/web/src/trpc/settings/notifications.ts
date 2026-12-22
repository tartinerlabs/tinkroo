import * as data from "@web/lib/data/settings/notifications";
import { JOB_ALERTS, ORDER_ALERTS } from "@web/lib/data/settings/types";
import * as z from "zod";
import { protectedProcedure, router } from "../init";

const hour = z.number().int().min(0).max(23);

export const notificationsRouter = router({
  get: protectedProcedure.query(() => data.getNotificationSettings()),

  setAlert: protectedProcedure
    .input(
      z.object({
        kind: z.enum([...ORDER_ALERTS, ...JOB_ALERTS]),
        channel: z.enum(["phone", "web"]),
        on: z.boolean(),
      }),
    )
    .mutation(({ input }) => data.setAlert(input)),

  /** Hours of the day in Singapore. `from` and `until` must differ. */
  setQuietHours: protectedProcedure
    .input(z.object({ on: z.boolean(), from: hour, until: hour }))
    .mutation(({ input }) => data.setQuietHours(input)),
});
