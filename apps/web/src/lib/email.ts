import { type Email, sendEmail } from "@web/workflows/send-email";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";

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

/**
 * Hands a receipt or refund email to a workflow, once: starting it again
 * within 30 days does nothing. Throws when it can't start, so the caller can
 * have it tried again.
 */
export async function sendPaymentEmail(
  email: Extract<Email, { paymentId: string }>,
) {
  if (!canEmail()) return;
  const id = email.type === "refund" ? email.refundId : email.paymentId;
  try {
    await start(sendEmail, [email], {
      hook: { token: `email:${email.type}:${id}`, minRetention: "30 days" },
    });
  } catch (error) {
    if (!HookConflictError.is(error)) throw error;
  }
}
