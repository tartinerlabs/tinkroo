/**
 * Waits for a print request's 24 hours to pass, then expires what's due, so
 * the customer hears on time even when nobody opens a page. Opening one does
 * the same, so a timer that never fires only makes it late.
 */

// biome-ignore lint/suspicious/noImportCycles: on purpose, see rounds.ts
import { expireRequests } from "@web/lib/data/orders/rounds";
import { sleep } from "workflow";

export async function expireRequest(expiresAt: Date) {
  "use workflow";
  await sleep(expiresAt);
  await expire();
}

async function expire() {
  "use step";
  await expireRequests();
}
