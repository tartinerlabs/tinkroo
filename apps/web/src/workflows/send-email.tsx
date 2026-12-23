/**
 * Sends one email through Resend: an order alert, a receipt or a refund.
 * Temporary failures are retried, and an idempotency key stops a retry from
 * sending it twice.
 */

import brand from "@tinkroo/brand";
import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import { orderPayments, orders } from "@web/db/schema/orders";
import { userSettings } from "@web/db/schema/settings";
import AlertEmail from "@web/emails/alert-email";
import ReceiptEmail from "@web/emails/receipt-email";
import RefundEmail from "@web/emails/refund-email";
import { COLOURS, MATERIALS } from "@web/lib/data/mock-store";
import {
  EMAIL_ALERTS,
  type EmailAlertKind,
} from "@web/lib/data/settings/types";
import { stopLinkFor } from "@web/lib/email-stop";
import { formatDate, formatSgd } from "@web/lib/format";
import { eq } from "drizzle-orm";
import type { ReactElement } from "react";
import { render } from "react-email";
import { type ErrorResponse, Resend } from "resend";
import { FatalError, getStepMetadata, RetryableError } from "workflow";

export type Email =
  | {
      type: "alert";
      userId: string;
      kind: EmailAlertKind;
      title: string;
      body: string;
      /** The web page the button opens, "/dashboard/orders/TK-1041". */
      path: string;
      orderId: string;
    }
  | { type: "receipt"; paymentId: string }
  | { type: "refund"; paymentId: string; refundId: string };

type Message = {
  to: string;
  subject: string;
  content: ReactElement;
  idempotencyKey: string;
  headers?: Record<string, string>;
  /** For filtering in Resend's dashboard. */
  tag: string;
};

/** A subdomain, so complaints about alerts never touch tinkroo.com's own reputation. */
const FROM = `${brand.name} <orders@notifications.tinkroo.com>`;
const REPLY_TO = "contact@tinkroo.com";
const SEND_TIMEOUT_MS = 15_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const ACTION_LABEL: Record<EmailAlertKind, string> = {
  accepted: "View and pay",
  requestEnded: "View your order",
  ready: "View pickup details",
  newRequest: "View the request",
  customerPaid: "View the job",
  customerCancelled: "View the job",
};

export async function sendEmail(email: Email) {
  "use workflow";
  await deliver(email);
}

async function deliver(email: Email) {
  "use step";
  const { stepId, attempt } = getStepMetadata();
  const message = await compose(email, stepId);
  // Nothing left to tell anyone
  if (!message) return;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: FROM,
      replyTo: REPLY_TO,
      // Anywhere else, Resend's own test address: test orders must never bounce
      // off, or bother, real inboxes, which would hurt the domain's reputation
      to:
        process.env.VERCEL_ENV === "production"
          ? message.to
          : `delivered+${message.tag}@resend.dev`,
      // A model's name can hold line breaks, which a subject can't
      subject: message.subject.replace(/\s+/g, " ").trim(),
      html: await render(message.content),
      text: await render(message.content, { plainText: true }),
      headers: message.headers,
      tags: [{ name: "type", value: message.tag }],
    },
    {
      idempotencyKey: message.idempotencyKey,
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    },
  );
  if (error) throw retryOrGiveUp(error, attempt, email);
}
deliver.maxRetries = 5;

/** Which failures are worth another try: https://resend.com/docs/api-reference/errors */
function retryOrGiveUp(error: ErrorResponse, attempt: number, email: Email) {
  const message = `Resend: ${error.name} (${error.statusCode}): ${error.message}`;
  if (error.name === "monthly_quota_exceeded") return new FatalError(message);
  // Resets at midnight UTC, 8 am in Singapore
  if (error.name === "daily_quota_exceeded") {
    // By then most of the 24 hours to reply are gone, and receipts need the
    // new day's emails more
    if (email.type === "alert" && email.kind === "newRequest")
      return new FatalError(message);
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

async function compose(email: Email, stepId: string): Promise<Message | null> {
  const site = new URL(process.env.BETTER_AUTH_URL as string).origin;
  switch (email.type) {
    case "alert":
      return alertMessage(email, stepId, site);
    case "receipt":
      return receiptMessage(email.paymentId, site);
    case "refund":
      return refundMessage(email.paymentId, email.refundId, site);
  }
}

async function alertMessage(
  email: Extract<Email, { type: "alert" }>,
  stepId: string,
  site: string,
): Promise<Message | null> {
  const { userId, kind, title, body, path, orderId } = email;
  const [user] = await db
    .select({ email: users.email, alerts: userSettings.alerts })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, userId));
  // They may have stopped these since, as a retry can be hours later
  if (!user || user.alerts?.[kind]?.email === false) return null;
  return {
    to: user.email,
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
    // The same alert can happen twice to one order, so its key is the step's
    idempotencyKey: `alert-${kind}/${stepId}`,
    // The inbox's own "Unsubscribe" button, which works in one tap
    headers: {
      "List-Unsubscribe": `<${site}${stopLinkFor("/api/email/stop", userId, kind)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    tag: kind,
  };
}

/** The payment, its order and the customer who paid. */
async function paymentRow(paymentId: string) {
  const [row] = await db
    .select({
      payment: orderPayments,
      title: orders.title,
      email: users.email,
      makerName: makerProfiles.displayName,
    })
    .from(orderPayments)
    .innerJoin(orders, eq(orders.id, orderPayments.orderId))
    .innerJoin(users, eq(users.id, orders.customerUserId))
    .leftJoin(
      makerProfiles,
      eq(makerProfiles.userId, orderPayments.makerUserId),
    )
    .where(eq(orderPayments.id, paymentId));
  return row;
}

async function receiptMessage(
  paymentId: string,
  site: string,
): Promise<Message | null> {
  const row = await paymentRow(paymentId);
  if (!row?.payment.paidAt || !row.payment.receiptNumber) return null;
  const { payment, title } = row;
  const lines = await db.query.orderLines.findMany({
    where: { orderId: payment.orderId },
    orderBy: { position: "asc" },
  });
  return {
    to: row.email,
    subject: `Receipt for ${payment.orderId} · ${title}`,
    content: (
      <ReceiptEmail
        site={site}
        orderId={payment.orderId}
        receiptNumber={row.payment.receiptNumber}
        title={title}
        makerName={row.makerName ?? "Your Maker"}
        paidOn={formatDate(row.payment.paidAt.toISOString())}
        lines={lines.map((l) => ({
          id: l.id,
          name: l.name,
          details: [
            MATERIALS.find((m) => m.id === l.material)?.name ?? l.material,
            COLOURS[l.colourId]?.name ?? l.colourId,
            `Qty ${l.quantity}`,
          ].join(" · "),
        }))}
        price={formatSgd(payment.quoteCents)}
        serviceFee={formatSgd(payment.serviceFeeCents)}
        total={formatSgd(payment.amountCents)}
        receiptUrl={`${site}/api/receipts/${payment.id}`}
      />
    ),
    idempotencyKey: `receipt/${payment.id}`,
    tag: "receipt",
  };
}

async function refundMessage(
  paymentId: string,
  refundId: string,
  site: string,
): Promise<Message | null> {
  const row = await paymentRow(paymentId);
  // Stripe can report a refund as failed after it succeeded
  if (
    row?.payment.refundStatus !== "succeeded" ||
    row.payment.stripeRefundId !== refundId
  )
    return null;
  const { payment, title } = row;
  const amount = formatSgd(payment.refundedCents);
  return {
    to: row.email,
    subject: `Refund of ${amount} for ${payment.orderId} · ${title}`,
    content: (
      <RefundEmail
        site={site}
        orderId={payment.orderId}
        title={title}
        amount={amount}
        orderUrl={`${site}/dashboard/orders/${payment.orderId}`}
      />
    ),
    // A refund that failed and was issued again is a new one
    idempotencyKey: `refund/${refundId}`,
    tag: "refund",
  };
}
