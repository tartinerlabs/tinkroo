"use server";

import {
  type ReceiptCompany,
  removeSavedCard,
  setReceiptCompany,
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

export async function setReceiptCompanyAction(company: ReceiptCompany | null) {
  const result = await setReceiptCompany(company);
  refresh();
  return result;
}
