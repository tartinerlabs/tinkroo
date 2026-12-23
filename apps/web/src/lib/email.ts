import NoticeEmail from "@web/emails/notice-email";
import { send, siteUrl } from "@web/lib/resend";
import { type Email, sendEmail } from "@web/workflows/send-email";
import { createElement } from "react";
import { start } from "workflow/api";

/** Whether email is set up on this server. */
export const canEmail = () => !!process.env.RESEND_API_KEY;

/**
 * Hands emails to a workflow each, which retries them. Never throws: an email
 * that can't be started must not break what caused it.
 */
export async function sendEmails(emails: Email[]) {
  if (!canEmail()) return;
  await Promise.all(
    emails.map((email) =>
      start(sendEmail, [email]).catch((error) =>
        console.error("[email] couldn't start", { type: email.type }, error),
      ),
    ),
  );
}

const DELETED_TRIES = 3;

/**
 * Tells someone their account is deleted. Sent straight away and not by a
 * workflow, which would keep the address of someone who asked us to delete it.
 */
export async function emailAccountDeleted(user: { id: string; email: string }) {
  if (!canEmail()) return;
  for (let attempt = 1; attempt <= DELETED_TRIES; attempt++) {
    const error = await send({
      to: user.email,
      subject: "We deleted your Tinkroo account",
      content: createElement(NoticeEmail, {
        site: siteUrl(),
        preview: "If you did not do this, reply to this email.",
        heading: "We deleted your account",
        lines: [
          "We deleted your Tinkroo account. You cannot get it back. We delete your files and photos too.",
          "If you did not do this, reply to this email immediately.",
        ],
      }),
      tag: "accountDeleted",
      idempotencyKey: `account-deleted/${user.id}`,
    }).catch((cause: unknown) => ({ name: "failed", message: String(cause) }));
    if (!error) return;
    // Never the address: they asked us to delete it
    console.error("[email] couldn't confirm a deletion", {
      attempt,
      error: error.name,
    });
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
}
