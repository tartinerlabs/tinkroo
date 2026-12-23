import brand from "@tinkroo/brand";
import type { ReactElement } from "react";
import { render } from "react-email";
import { Resend } from "resend";

export type Message = {
  to: string;
  /** Who a reply goes to. Support, unless this email is for support. */
  replyTo?: string;
  subject: string;
  content: ReactElement;
  headers?: Record<string, string>;
  /** What kind of email it is, for filtering in Resend's dashboard. */
  tag: string;
  /** Sending again with the same key within 24 hours does nothing. */
  idempotencyKey: string;
};

/** A subdomain, so complaints about alerts never touch tinkroo.com's own reputation. */
const FROM = `${brand.name} <orders@notifications.tinkroo.com>`;
export const SUPPORT = "contact@tinkroo.com";
const SEND_TIMEOUT_MS = 15_000;

/** The site's address, for links in emails. */
export const siteUrl = () =>
  new URL(process.env.BETTER_AUTH_URL as string).origin;

/** Sends one email, once. Returns Resend's error, if any, for the caller to retry. */
export async function send(message: Message) {
  const { to, replyTo, subject, content, headers, tag, idempotencyKey } =
    message;
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send(
    {
      from: FROM,
      replyTo: replyTo ?? SUPPORT,
      // Anywhere else, Resend's own test address: test orders must never bounce
      // off, or bother, real inboxes, which would hurt the domain's reputation
      to:
        process.env.VERCEL_ENV === "production"
          ? to
          : `delivered+${tag}@resend.dev`,
      // A model's name can hold line breaks, which a subject can't
      subject: subject.replace(/\s+/g, " ").trim(),
      html: await render(content),
      text: await render(content, { plainText: true }),
      headers,
      tags: [{ name: "type", value: tag }],
    },
    { idempotencyKey, signal: AbortSignal.timeout(SEND_TIMEOUT_MS) },
  );
  return error;
}
