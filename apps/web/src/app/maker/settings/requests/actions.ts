"use server";

import type { BreakLength } from "@web/lib/data/settings/choices";
import {
  type RequestSettingsChanges,
  setBreak,
  updateRequestSettings,
} from "@web/lib/data/settings/requests";
import { refresh } from "next/cache";

export async function updateRequestSettingsAction(
  changes: RequestSettingsChanges,
) {
  const result = await updateRequestSettings(changes);
  refresh();
  return result;
}

export async function setBreakAction(length: BreakLength | null) {
  const result = await setBreak(length);
  refresh();
  return result;
}
