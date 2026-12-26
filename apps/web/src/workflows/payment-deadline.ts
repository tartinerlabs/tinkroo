/**
 * Waits on an accepted order that isn't paid yet: reminds the customer, then
 * sends the order back to them when the time to pay is over. Opening the order
 * does the second part too, so a timer that never fires only makes it late.
 */

import {
  releaseUnpaid,
  remindToPay,
} from "@web/lib/data/orders/payment-deadline";
import { RetryableError, sleep } from "workflow";

export type PaymentDeadline = {
  orderId: string;
  /** Which acceptance this is for: the order can come back and be accepted again. */
  acceptedAt: Date;
  remindAt: Date;
  payBy: Date;
};

export async function paymentDeadline(deadline: PaymentDeadline) {
  "use workflow";
  await sleep(deadline.remindAt);
  try {
    await remind(deadline.orderId, deadline.acceptedAt);
  } catch {
    // Out of retries. A missed reminder must not stop the release
  }
  await sleep(deadline.payBy);
  await release(deadline.orderId, deadline.acceptedAt);
}

async function remind(orderId: string, acceptedAt: Date) {
  "use step";
  await remindToPay(orderId, acceptedAt);
}

async function release(orderId: string, acceptedAt: Date) {
  "use step";
  const result = await releaseUnpaid(orderId, acceptedAt).catch(
    (error: unknown) => {
      // Usually Stripe being down: give it time
      throw new RetryableError(`Couldn't release ${orderId}: ${error}`, {
        retryAfter: "10m",
      });
    },
  );
  // A payment might still go through: look again rather than take the order
  if (result === "processing")
    throw new RetryableError(`Payment for ${orderId} is still open`, {
      retryAfter: "10m",
    });
}
release.maxRetries = 12;
