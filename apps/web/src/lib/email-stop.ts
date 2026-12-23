import { createHmac, timingSafeEqual } from "node:crypto";
import { serializeStopEmails } from "@web/app/email/stop/search-params";
import {
  type EmailAlertKind,
  isEmailAlert,
  JOB_ALERTS,
  ORDER_ALERTS,
} from "@web/lib/data/settings/types";

/** What a "Stop these emails" link carries. */
export type StopLink = {
  user: string | null;
  kind: string | null;
  signature: string | null;
};

/** Only our own emails can carry a working link: it's signed for one person and one kind. */
const sign = (userId: string, kind: EmailAlertKind) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET as string)
    .update(`email-stop:${kind}:${userId}`)
    .digest("base64url");

/** The query string that stops one kind of email for one person. It never expires. */
export const stopLinkFor = (
  path: "/email/stop" | "/api/email/stop",
  userId: string,
  kind: EmailAlertKind,
) =>
  serializeStopEmails(path, {
    user: userId,
    kind,
    signature: sign(userId, kind),
  });

/** Whose emails a link stops, or null when it isn't one of ours. */
export function readStopLink({ user, kind, signature }: StopLink) {
  const known = [...ORDER_ALERTS, ...JOB_ALERTS].find((k) => k === kind);
  if (!user || !signature || !known || !isEmailAlert(known)) return null;
  const expected = Buffer.from(sign(user, known));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return null;
  return { userId: user, kind: known };
}
