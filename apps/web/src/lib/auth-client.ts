import { forgetBrowser } from "@web/lib/browser-alerts";
import { createAuthClient } from "better-auth/react";
import posthog from "posthog-js";

export const authClient = createAuthClient();

/** Logs out and goes to log in. This browser stops getting the account's alerts. */
export async function logOut() {
  // Needs the session, so before it ends. A failure never keeps anyone logged in.
  await forgetBrowser().catch(() => undefined);
  await authClient.signOut();
  posthog.reset();
  // Full page load so no state from the signed-in session stays mounted.
  window.location.href = "/login";
}
