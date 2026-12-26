import { db } from "@web/db";
import { stripeEvents } from "@web/db/schema/stripe";
import {
  applyDispute,
  refundLater,
  syncPayment,
  syncRefunds,
} from "@web/lib/payments";
import { syncPayouts } from "@web/lib/payouts";
import { getStripe } from "@web/lib/stripe";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";

/**
 * Every Stripe event comes here: snapshot (v1) events from the platform and
 * from connected accounts, and thin (v2) account events.
 *
 * - Each signature is checked by the SDK. With a secret missing it can't
 *   verify, so the event is refused rather than trusted.
 * - Each event is handled once; a redelivery is acknowledged and skipped.
 * - Work is small (one Stripe read, one row update) and done before replying,
 *   so a failure returns 500 and Stripe retries it.
 * - Production and local share one Stripe sandbox, so events for accounts or
 *   orders this database doesn't know are acknowledged and ignored. The one
 *   exception is a lost dispute: the Maker's share is reversed from Stripe's
 *   own data, once per dispute, even if the order is gone.
 * - Payments, refunds and disputes are re-read from Stripe rather than taken
 *   from the event, so a late or out-of-order event can't undo a newer state.
 *
 * Secrets: STRIPE_WEBHOOK_SECRET (platform events), STRIPE_CONNECT_WEBHOOK_SECRET
 * (connected-account events, when that's a separate endpoint) and
 * STRIPE_THIN_WEBHOOK_SECRET (v2 events). Locally, `stripe listen` prints one
 * secret for all three.
 */
export async function POST(request: Request) {
  const payload = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!signature) return text("Missing Stripe-Signature", 400);

  // Only to pick which secret to check; nothing is trusted before that
  let kind: string | undefined;
  try {
    kind = (JSON.parse(payload) as { object?: string }).object;
  } catch {
    return text("Not JSON", 400);
  }

  if (kind === "v2.core.event") return thinEvent(payload, signature);
  if (kind === "event") return snapshotEvent(payload, signature);
  return text("Unknown event shape", 400);
}

// ---------- thin (v2) events ----------

const ACCOUNT_EVENTS = new Set([
  "v2.core.account.updated",
  "v2.core.account[requirements].updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
  "v2.core.account[configuration.recipient].updated",
]);

async function thinEvent(payload: string, signature: string) {
  let notification: Stripe.V2.Core.EventNotification;
  try {
    notification = getStripe().parseEventNotification(
      payload,
      signature,
      process.env.STRIPE_THIN_WEBHOOK_SECRET as string,
    );
  } catch {
    return text("Bad signature", 400);
  }

  return once(notification.id, notification.type, async () => {
    if (!ACCOUNT_EVENTS.has(notification.type)) return;
    const related =
      "related_object" in notification ? notification.related_object : null;
    const accountId =
      related && "id" in related && typeof related.id === "string"
        ? related.id
        : undefined;
    if (!accountId) return;
    // Always re-read the account: thin events carry no data, and they can
    // arrive out of order
    const known = await syncPayouts(accountId);
    if (!known)
      console.info(`[stripe] ${notification.type} for unknown ${accountId}`);
  });
}

// ---------- snapshot (v1) events ----------

async function snapshotEvent(payload: string, signature: string) {
  const secrets = [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
  ].filter((s): s is string => !!s);
  let event: Stripe.Event | undefined;
  for (const secret of secrets) {
    try {
      event = await getStripe().webhooks.constructEventAsync(
        payload,
        signature,
        secret,
      );
      break;
    } catch {
      // Try the next secret
    }
  }
  if (!event) return text("Bad signature", 400);
  const e = event;

  return once(e.id, e.type, async () => {
    switch (e.type) {
      case "payout.failed": {
        // A Maker's payout to their bank failed. Stripe asks them for new
        // bank details; re-read the account so setup shows it
        if (e.account) await syncPayouts(e.account);
        console.warn(
          `[stripe] payout ${e.data.object.id} failed for ${e.account}: ${e.data.object.failure_code}`,
        );
        return;
      }
      case "payment_intent.succeeded":
      case "payment_intent.processing":
      case "payment_intent.payment_failed":
      case "payment_intent.canceled": {
        // Re-read the PaymentIntent: events can arrive out of order
        const known = await syncPayment(e.data.object.id);
        if (!known)
          console.info(`[stripe] ${e.type} for unknown ${e.data.object.id}`);
        return;
      }
      case "refund.created":
      case "refund.updated":
      case "refund.failed": {
        const { payment_intent: intent } = e.data.object;
        const intentId = typeof intent === "string" ? intent : intent?.id;
        const payment = intentId ? await syncRefunds(intentId) : null;
        // It failed, so the customer still waits for the money
        if (payment?.isDue) await refundLater(payment.orderId);
        return;
      }
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed":
        await applyDispute(
          await getStripe().disputes.retrieve(e.data.object.id),
        );
        return;
      default:
        return;
    }
  });
}

// ---------- helpers ----------

/** Runs an event's handler once; a redelivery is acknowledged and skipped. */
async function once(id: string, type: string, handle: () => Promise<void>) {
  const [seen] = await db
    .select({ id: stripeEvents.id })
    .from(stripeEvents)
    .where(eq(stripeEvents.id, id))
    .limit(1);
  if (seen) return text("Already handled", 200);
  try {
    await handle();
  } catch (error) {
    console.error(`[stripe] ${type} ${id} failed`, error);
    // Not recorded, so Stripe's retry runs it again
    return text("Handler failed", 500);
  }
  await db.insert(stripeEvents).values({ id, type }).onConflictDoNothing();
  return text("ok", 200);
}

const text = (body: string, status: number) => new Response(body, { status });
