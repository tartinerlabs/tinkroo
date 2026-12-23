import {
  loadStopEmailsSearchParams,
  serializeStopEmails,
} from "@web/app/email/stop/search-params";
import { stopAlertEmails } from "@web/lib/data/settings/notifications";
import { type NextRequest, NextResponse } from "next/server";

/**
 * An inbox's own "Unsubscribe" button posts here (RFC 8058): no login, no
 * questions, a blank answer.
 */
export async function POST(request: NextRequest) {
  const result = await stopAlertEmails(loadStopEmailsSearchParams(request));
  return new Response(null, { status: result.ok ? 200 : 400 });
}

/** Opened as a page instead: ask first, since inboxes open links to scan them. */
export function GET(request: NextRequest) {
  const link = loadStopEmailsSearchParams(request);
  return NextResponse.redirect(
    new URL(serializeStopEmails("/email/stop", link), request.url),
    303,
  );
}
