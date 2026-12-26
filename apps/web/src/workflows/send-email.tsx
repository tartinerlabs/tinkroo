/**
 * Sends one email about an order: an alert, a problem report, or a refund that
 * needs a person. Temporary failures are retried, and an idempotency key stops
 * a retry from sending it twice. Receipts and refunds aren't here: Stripe
 * emails those.
 */

import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import { orders } from "@web/db/schema/orders";
import { userSettings } from "@web/db/schema/settings";
import AlertEmail from "@web/emails/alert-email";
import NoticeEmail from "@web/emails/notice-email";
import {
  EMAIL_ALERTS,
  type EmailAlertKind,
} from "@web/lib/data/settings/types";
import type { ReportReason } from "@web/lib/data/types";
import { stopLinkFor } from "@web/lib/email-stop";
import { type Message, SUPPORT, send, siteUrl } from "@web/lib/resend";
import { eq } from "drizzle-orm";
import type { ErrorResponse } from "resend";
import {
  createHook,
  FatalError,
  getStepMetadata,
  RetryableError,
} from "workflow";

type Alert = {
  type: "alert";
  userId: string;
  kind: EmailAlertKind;
  title: string;
  body: string;
  /** The web page the button opens, "/dashboard/orders/TK-1041". */
  path: string;
  orderId: string;
};

export type Email =
  | Alert
  /** A problem a customer reported: to us, and to them so they know we have it. */
  | { type: "report"; to: "support" | "customer"; orderId: string }
  /** To us: a refund that a person must make. */
  | { type: "refundStuck"; orderId: string; paymentId: string };

/** Held for 30 days by the run that tells us about a stuck refund. */
export const refundStuckToken = (paymentId: string) =>
  `refund-stuck:${paymentId}`;

const DAY_MS = 24 * 60 * 60 * 1000;

const ACTION_LABEL: Record<EmailAlertKind, string> = {
  accepted: "Pay for the order",
  requestEnded: "See your order",
  ready: "See the pickup details",
  newRequest: "See the request",
  customerPaid: "See the order",
  customerCancelled: "See the order",
};

/** The reasons in REPORT_LABEL, in the emails' simplified English. */
const PROBLEM: Record<ReportReason, string> = {
  wrong_print: "The print is not the same as the order",
  broken_or_missing: "Parts are broken or missing",
  no_show: "The Maker did not come",
  other: "A different problem",
};

export async function sendEmail(email: Email) {
  "use workflow";
  try {
    await deliver(email);
  } catch (error) {
    // Not sent, so its token must not stop the next try for 30 days
    if (email.type === "refundStuck")
      createHook({ token: refundStuckToken(email.paymentId) }).dispose();
    throw error;
  }
}

async function deliver(email: Email) {
  "use step";
  const { stepId, attempt } = getStepMetadata();
  const message = await messageFor(email, stepId);
  if (!message) return;
  const error = await send(message);
  if (error) throw retryOrGiveUp(error, attempt, message.tag);
}
deliver.maxRetries = 5;

async function messageFor(email: Email, stepId: string) {
  switch (email.type) {
    case "alert":
      return alertMessage(email, stepId);
    case "report":
      return reportMessage(email.orderId, email.to, stepId);
    case "refundStuck":
      return refundStuckMessage(email.orderId, email.paymentId);
  }
}

/** Which failures are worth another try: https://resend.com/docs/api-reference/errors */
function retryOrGiveUp(error: ErrorResponse, attempt: number, tag: string) {
  const message = `Resend: ${error.name} (${error.statusCode}): ${error.message}`;
  if (error.name === "monthly_quota_exceeded") return new FatalError(message);
  // Resets at midnight UTC, 8 am in Singapore
  if (error.name === "daily_quota_exceeded") {
    // By then most of the 24 hours to reply are gone
    if (tag === "newRequest") return new FatalError(message);
    const now = Date.now();
    return new RetryableError(message, {
      retryAfter: new Date(now - (now % DAY_MS) + DAY_MS + 60_000),
    });
  }
  const isTemporary =
    error.statusCode === null ||
    error.statusCode === 429 ||
    error.statusCode >= 500 ||
    error.name === "concurrent_idempotent_requests";
  if (!isTemporary) return new FatalError(message);
  return new RetryableError(message, {
    // Nothing else tells us about this refund, so wait for a long outage to end
    retryAfter: tag === "refundStuck" ? "1h" : 2 ** attempt * 1000,
  });
}

async function alertMessage(
  { userId, kind, title, body, path, orderId }: Alert,
  stepId: string,
): Promise<Message | null> {
  const [user] = await db
    .select({ address: users.email, alerts: userSettings.alerts })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, userId));
  // The account is gone, or they stopped these since: a retry can be hours later
  if (!user || user.alerts?.[kind]?.email === false) return null;
  const site = siteUrl();
  return {
    to: user.address,
    // Requests from one area share a title, and Gmail would stack them as one
    subject: kind === "newRequest" ? `${title} · ${orderId}` : title,
    content: (
      <AlertEmail
        site={site}
        orderId={orderId}
        title={title}
        body={body}
        action={{ label: ACTION_LABEL[kind], url: `${site}${path}` }}
        stop={{
          topic: EMAIL_ALERTS[kind],
          url: `${site}${stopLinkFor("/email/stop", userId, kind)}`,
        }}
        settingsUrl={`${site}/dashboard/settings/notifications`}
      />
    ),
    // The inbox's own "Unsubscribe" button, which works in one tap
    headers: {
      "List-Unsubscribe": `<${site}${stopLinkFor("/api/email/stop", userId, kind)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    tag: kind,
    // The same alert can happen twice to one order, so the key is the step's
    idempotencyKey: `alert-${kind}/${stepId}`,
  };
}

async function reportMessage(
  orderId: string,
  to: "support" | "customer",
  stepId: string,
): Promise<Message | null> {
  const [row] = await db
    .select({
      title: orders.title,
      reason: orders.reportReason,
      details: orders.reportDetails,
      customer: users.name,
      address: users.email,
      maker: makerProfiles.displayName,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.customerUserId))
    .leftJoin(makerProfiles, eq(makerProfiles.userId, orders.makerUserId))
    .where(eq(orders.id, orderId));
  if (!row?.reason) return null;
  const reason = PROBLEM[row.reason];
  if (to === "customer")
    return {
      to: row.address,
      subject: `We received your problem report · ${row.title}`,
      content: (
        <NoticeEmail
          site={siteUrl()}
          preview={`${orderId} · We will read your report and send you an email.`}
          heading="We received your problem report"
          lines={[
            `Order: ${orderId} · ${row.title}`,
            `Problem: ${reason}`,
            "We will read your report and send you an email. If you have more information or photos, reply to this email.",
          ]}
        />
      ),
      tag: "reportReceived",
      idempotencyKey: `report-customer/${stepId}`,
    };
  return {
    to: SUPPORT,
    // Replying goes straight to the customer
    replyTo: row.address,
    subject: `Problem report for ${orderId} · ${row.title}`,
    content: (
      <NoticeEmail
        site={siteUrl()}
        preview={`${reason}. ${row.details ?? ""}`}
        heading={`Problem report for ${orderId}`}
        lines={[
          `Order: ${row.title}`,
          `Problem: ${reason}`,
          `Details: ${row.details ?? "None"}`,
          `Customer: ${row.customer} (${row.address})`,
          `Maker: ${row.maker ?? "None"}`,
        ]}
      />
    ),
    tag: "report",
    idempotencyKey: `report-support/${stepId}`,
  };
}

/** No names or addresses: the order and the payment are enough to find them. */
const refundStuckMessage = (orderId: string, paymentId: string): Message => ({
  to: SUPPORT,
  subject: `Refund not complete for ${orderId}`,
  content: (
    <NoticeEmail
      site={siteUrl()}
      preview={`${orderId} · The customer does not have the money.`}
      heading={`Refund not complete for ${orderId}`}
      lines={[
        `Order: ${orderId}`,
        `Payment: ${paymentId}`,
        "We tried to refund this payment many times, but Stripe did not complete the refund. The customer does not have the money.",
        "Find the payment in Stripe. Read the reason, then make the refund there.",
      ]}
    />
  ),
  tag: "refundStuck",
  idempotencyKey: `refund-stuck/${paymentId}`,
});
