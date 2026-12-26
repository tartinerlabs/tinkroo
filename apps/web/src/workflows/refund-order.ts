/**
 * Makes sure an order's due refunds reach the customer. Whoever cancels tries
 * at once too, so this usually finds nothing left. When Stripe is down, or
 * that request died, it tries again for over a day: Stripe can repeat an
 * error for 24 hours. After that a person has to look.
 */

import { emailRefundStuck } from "@web/lib/email";
// biome-ignore lint/suspicious/noImportCycles: on purpose, a late payment is refunded with this workflow behind it
import { issueRefunds, refundsDue } from "@web/lib/payments";
import { getStepMetadata, RetryableError, sleep } from "workflow";

export async function refundOrder(orderId: string) {
  "use workflow";
  await sleep("1m");
  try {
    await refund(orderId);
  } catch {
    // Out of retries
    await tellSupport(orderId);
  }
}

async function refund(orderId: string) {
  "use step";
  const { attempt } = getStepMetadata();
  const left = await issueRefunds(orderId).catch((error: unknown) => {
    console.error("[stripe] couldn't refund", { orderId }, error);
    return 1;
  });
  if (left > 0)
    throw new RetryableError(`${left} refunds left for ${orderId}`, {
      retryAfter: attempt <= 6 ? "10m" : "1h",
    });
}
// 1 hour of quick tries, then 30 hours
refund.maxRetries = 36;

async function tellSupport(orderId: string) {
  "use step";
  for (const { id, stripePaymentIntentId } of await refundsDue(orderId))
    await emailRefundStuck(orderId, stripePaymentIntentId ?? id);
}
