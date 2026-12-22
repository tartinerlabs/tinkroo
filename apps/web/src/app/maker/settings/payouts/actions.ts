"use server";

import { changePayoutSchedule } from "@web/lib/data/settings/payouts";
import type { PayoutSchedule } from "@web/lib/payouts";
import { refresh } from "next/cache";

export async function changePayoutScheduleAction(every: PayoutSchedule) {
  const result = await changePayoutSchedule(every);
  refresh();
  return result;
}
