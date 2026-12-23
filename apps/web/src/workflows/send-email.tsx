/**
 * Emails one order alert through Resend. Temporary failures are retried, and
 * an idempotency key stops a retry from sending it twice. Receipts and refunds
 * aren't here: Stripe emails those.
 */

import brand from "@tinkroo/brand";
import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { userSettings } from "@web/db/schema/settings";
import AlertEmail from "@web/emails/alert-email";
import {
  EMAIL_ALERTS,
  type EmailAlertKind,
} from "@web/lib/data/settings/types";
import { stopLinkFor } from "@web/lib/email-stop";
import { eq } from "drizzle-orm";
import { render } from "react-email";
import { type ErrorResponse, Resend } from "resend";
import { FatalError, getStepMetadata, RetryableError } from "workflow";

export type Email = {
  userId: string;
  kind: EmailAlertKind;
  title: string;
  body: string;
  /** The web page the button opens, "/dashboard/orders/TK-1041". */
  path: string;
  orderId: string;
};

/** A subdomain, so complaints about alerts never touch tinkroo.com's own reputation. */
const FROM = `${brand.name} <orders@notifications.tinkroo.com>`;
const REPLY_TO = "contact@tinkroo.com";
const SEND_TIMEOUT_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ACTION_LABEL: Record<EmailAlertKind, string> = {
  accepted: "Pay for the order",
  requestEnded: "See your order",
  ready: "See the pickup details",
  newRequest: "See the request",
  customerPaid: "See the order",
  customerCancelled: "See the order",
};

export async function sendEmail(email: Email) {
  "use workflow";
  await deliver(email);
}

async function deliver(email: Email) {
  "use step";
  const { stepId, attempt } = getStepMetadata();
  const { userId, kind, title, body, path, orderId } = email;
  const [user] = await db
    .select({ address: users.email, alerts: userSettings.alerts })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, userId));
  // The account is gone, or they stopped these since: a retry can be hours later
  if (!user || user.alerts?.[kind]?.email === false) return;

  const site = new URL(process.env.BETTER_AUTH_URL as string).origin;
  const content = (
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
  );
  // Requests from one area share a title, and Gmail would stack them as one
  const subject = kind === "newRequest" ? `${title} · ${orderId}` : title;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: FROM,
      replyTo: REPLY_TO,
      // Anywhere else, Resend's own test address: test orders must never bounce
      // off, or bother, real inboxes, which would hurt the domain's reputation
      to:
        process.env.VERCEL_ENV === "production"
          ? user.address
          : `delivered+${kind}@resend.dev`,
      // A model's name can hold line breaks, which a subject can't
      subject: subject.replace(/\s+/g, " ").trim(),
      html: await render(content),
      text: await render(content, { plainText: true }),
      // The inbox's own "Unsubscribe" button, which works in one tap
      headers: {
        "List-Unsubscribe": `<${site}${stopLinkFor("/api/email/stop", userId, kind)}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      // For filtering in Resend's dashboard
      tags: [{ name: "type", value: kind }],
    },
    {
      // The same alert can happen twice to one order, so the key is the step's
      idempotencyKey: `alert-${kind}/${stepId}`,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    },
  );
  if (error) throw retryOrGiveUp(error, attempt, kind);
}
deliver.maxRetries = 5;

/** Which failures are worth another try: https://resend.com/docs/api-reference/errors */
function retryOrGiveUp(
  error: ErrorResponse,
  attempt: number,
  kind: EmailAlertKind,
) {
  const message = `Resend: ${error.name} (${error.statusCode}): ${error.message}`;
  if (error.name === "monthly_quota_exceeded") return new FatalError(message);
  // Resets at midnight UTC, 8 am in Singapore
  if (error.name === "daily_quota_exceeded") {
    // By then most of the 24 hours to reply are gone
    if (kind === "newRequest") return new FatalError(message);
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
  return isTemporary
    ? new RetryableError(message, { retryAfter: 2 ** attempt * 1000 })
    : new FatalError(message);
}
