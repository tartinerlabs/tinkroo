"use server";

import * as data from "@web/lib/data/settings/notifications";
import type { AlertChannel, AlertKind } from "@web/lib/data/settings/types";
import { refresh } from "next/cache";

export async function setAlertAction(input: {
  kind: AlertKind;
  channel: AlertChannel;
  on: boolean;
}) {
  const result = await data.setAlert(input);
  refresh();
  return result;
}

export async function setQuietHoursAction(input: data.QuietHours) {
  const result = await data.setQuietHours(input);
  refresh();
  return result;
}

// No refresh for these: pages don't show them, each browser checks its own

export async function isBrowserSubscribedAction(endpoint: string) {
  return data.isBrowserSubscribed(endpoint);
}

export async function saveBrowserSubscriptionAction(
  subscription: data.BrowserSubscription,
) {
  return data.saveBrowserSubscription(subscription);
}

export async function removeBrowserSubscriptionAction(endpoint: string) {
  return data.removeBrowserSubscription(endpoint);
}
