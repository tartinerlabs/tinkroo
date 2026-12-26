import { appReturnUrl, refreshPayouts } from "@web/lib/data/maker/payouts-link";
import { redirect } from "next/navigation";
import { type NextRequest, NextResponse } from "next/server";
import { loadPayoutsBackSearchParams } from "./search-params";

/**
 * Where Stripe sends a Maker back to. Coming back doesn't mean payouts are on:
 * the web re-reads the status from Stripe here, and the app does the same when
 * its browser closes. Webhooks keep it current either way.
 *
 * ?to=<app address> goes back into the app (only our own app schemes);
 * ?from=profile goes back to Profile, ?from=settings to Settings; otherwise to
 * setup.
 */
export async function GET(request: NextRequest) {
  const { to, from } = loadPayoutsBackSearchParams(request);
  const app = appReturnUrl(to);
  if (app) return NextResponse.redirect(app, 303);
  await refreshPayouts();
  // A relative path: request.nextUrl holds the dev server's own address
  // (localhost:<port>), not the host the Maker used
  if (from === "settings") redirect("/maker/settings/payouts");
  redirect(from === "profile" ? "/maker/profile" : "/maker/onboarding");
}
