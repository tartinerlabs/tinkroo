"use server";

import { stopAlertEmails } from "@web/lib/data/settings/notifications";
import type { StopLink } from "@web/lib/email-stop";

export async function stopEmailsAction(link: StopLink) {
  return stopAlertEmails(link);
}
