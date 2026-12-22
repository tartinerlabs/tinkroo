"use server";

import {
  removeSavedCard,
  startAddingCard,
} from "@web/lib/data/settings/payments";
import { refresh } from "next/cache";

export async function startAddingCardAction() {
  return startAddingCard();
}

export async function removeSavedCardAction(id: string) {
  const result = await removeSavedCard(id);
  refresh();
  return result;
}
