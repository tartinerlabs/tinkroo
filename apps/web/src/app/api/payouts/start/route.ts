import { serializeOnboarding } from "@web/app/maker/onboarding/search-params";
import { serializePayoutsSettings } from "@web/app/maker/settings/payouts/search-params";
import { payoutsLink } from "@web/lib/data/maker/payouts-link";
import { redirect } from "next/navigation";
import { type NextRequest, NextResponse } from "next/server";
import { loadPayoutsStartSearchParams } from "./search-params";

/**
 * Sends a signed-in Maker to Stripe's hosted payouts pages. Also Stripe's
 * refresh URL on the web: an expired link lands here and gets a fresh one.
 *
 * ?kind=setup (default) or dashboard; ?from=profile or
 * settings to come back there.
 */
export async function GET(request: NextRequest) {
  const { kind, from } = loadPayoutsStartSearchParams(request);
  const result = await payoutsLink(kind, { from: from ?? undefined });
  if (result.ok) return NextResponse.redirect(result.data.url, 303);
  // A relative path: request.nextUrl holds the dev server's own address
  // (localhost:<port>), not the host the Maker used
  if (from === "settings")
    redirect(
      serializePayoutsSettings("/maker/settings/payouts", {
        payoutsError: result.error,
      }),
    );
  redirect(
    from === "profile"
      ? "/maker/profile"
      : serializeOnboarding("/maker/onboarding", {
          step: "payouts",
          payoutsError: result.error,
        }),
  );
}
