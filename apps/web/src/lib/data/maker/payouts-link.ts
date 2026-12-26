import "server-only";
import { serializePayoutsBack } from "@web/app/api/payouts/back/search-params";
import { serializePayoutsStart } from "@web/app/api/payouts/start/search-params";
import { createPayoutsLink, PayoutsError, syncPayouts } from "@web/lib/payouts";
import { headers } from "next/headers";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import type { ActionResult } from "../types";
import { loadMaker } from "./record";

/**
 * App schemes Stripe may send a Maker back to (one per build), as in auth.ts.
 * Expo Go's exp:// opens anyone's app, so only while developing.
 */
const APP_SCHEMES = [
  "tinkroo:",
  "tinkroo-preview:",
  "tinkroo-dev:",
  ...(process.env.NODE_ENV === "development" ? ["exp:"] : []),
];

/**
 * This site's public address, for links Stripe sends people back to. Read from
 * the forwarded headers: behind a proxy (Vercel, portless) request.nextUrl
 * carries the server's own localhost address, not the public one.
 */
async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/** An app address Stripe may return to, or null if it isn't one of ours. */
export function appReturnUrl(url: string | null | undefined) {
  if (!url) return null;
  try {
    return APP_SCHEMES.includes(new URL(url).protocol) ? url : null;
  } catch {
    return null;
  }
}

/**
 * A link to Stripe's hosted pages: `setup` to set up payouts or give Stripe
 * details it needs, `dashboard` to see payouts and bank details. From the
 * app, pass the app address to come back to; on the web, the Maker comes
 * back to setup (or Profile, or Settings).
 */
export async function payoutsLink(
  kind: "setup" | "dashboard",
  options: { app?: string; from?: "profile" | "settings" } = {},
): Promise<ActionResult<{ url: string }>> {
  const user = await signedInUser();
  const origin = await siteOrigin();
  const app = appReturnUrl(options.app);
  if (options.app && !app)
    return fail("invalid_input", "That return address isn't allowed.");
  const back = new URL(
    serializePayoutsBack(
      "/api/payouts/back",
      app ? { to: app } : { from: options.from },
    ),
    origin,
  );
  // An expired web link makes a fresh one; the app asks again itself
  const refresh = app
    ? back
    : new URL(
        serializePayoutsStart("/api/payouts/start", {
          kind,
          from: options.from,
        }),
        origin,
      );
  try {
    const url = await createPayoutsLink(user, kind, {
      refreshUrl: refresh.toString(),
      returnUrl: back.toString(),
    });
    return { ok: true, data: { url } };
  } catch (error) {
    if (error instanceof PayoutsError)
      return fail("invalid_state", error.message);
    console.error("[payouts] couldn't make a Stripe link", error);
    return fail(
      "unavailable",
      "We couldn't reach our payments partner. Try again in a minute.",
    );
  }
}

/**
 * Reads the Maker's payout status from Stripe now, after they leave the
 * onboarding form. Webhooks keep it current otherwise.
 */
export async function refreshPayouts(): Promise<ActionResult> {
  const user = await signedInUser();
  const maker = await loadMaker(user.id);
  if (!maker?.stripeAccountId) return ok;
  try {
    await syncPayouts(maker.stripeAccountId);
  } catch (error) {
    console.error("[payouts] couldn't refresh status", error);
  }
  return ok;
}
