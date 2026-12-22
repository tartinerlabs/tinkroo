"use server";

import {
  type OrderingChanges,
  updateOrderingSettings,
} from "@web/lib/data/settings/ordering";
import { refresh } from "next/cache";

export async function updateOrderingSettingsAction(changes: OrderingChanges) {
  const result = await updateOrderingSettings(changes);
  refresh();
  return result;
}
