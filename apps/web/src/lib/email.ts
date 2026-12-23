import { type Email, sendEmail } from "@web/workflows/send-email";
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
