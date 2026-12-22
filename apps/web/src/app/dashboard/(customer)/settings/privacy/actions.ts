"use server";

import * as privacy from "@web/lib/data/settings/privacy";
import { refresh } from "next/cache";

export async function setShareUsageAction(on: boolean) {
  const result = await privacy.setShareUsage(on);
  refresh();
  return result;
}

export async function blockUserAction(orderId: string) {
  const result = await privacy.blockUser(orderId);
  refresh();
  return result;
}

export async function unblockUserAction(userId: string) {
  const result = await privacy.unblockUser(userId);
  refresh();
  return result;
}
