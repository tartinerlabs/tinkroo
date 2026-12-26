/**
 * Waits for a print request's 24 hours to pass, then expires that one order,
 * so the customer hears on time even when nobody opens a page. Opening one
 * does the same, so a timer that never fires only makes it late.
 */

// biome-ignore lint/suspicious/noImportCycles: on purpose, see rounds.ts
import { expireRequests } from "@web/lib/data/orders/rounds";
import { sleep } from "workflow";

/** Without `orderId`, as older runs were started, it expires everything due. */
export async function expireRequest(expiresAt: Date, orderId?: string) {
  "use workflow";
  await sleep(expiresAt);
  await expire(orderId);
}

async function expire(orderId?: string) {
  "use step";
  await expireRequests(orderId);
}
