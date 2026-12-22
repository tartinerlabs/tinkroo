"use client";

import { authClient } from "@web/lib/auth-client";
import posthog from "posthog-js";
import { useEffect } from "react";

type User = { id: string; email: string; name: string };

/** Turns PostHog on, tied to the account if there is one, or off. */
export function setUsageSharing(on: boolean, user?: User) {
  if (!posthog.__loaded) return;
  if (!on) {
    posthog.opt_out_capturing();
    // Forget who they are, so later logged-out visits aren't tied to them
    if (posthog.get_distinct_id() === user?.id) posthog.reset();
    return;
  }
  posthog.opt_in_capturing({ captureEventName: false });
  if (user) posthog.identify(user.id, { email: user.email, name: user.name });
}

/** The account's "Help improve Tinkroo" setting. */
async function fetchUsageSharing(): Promise<boolean> {
  const res = await fetch("/api/trpc/settings.privacy.shareUsage");
  if (!res.ok) throw new Error(`Couldn't read the setting (${res.status})`);
  return (await res.json()).result.data;
}

/** Turns PostHog on for visitors, and for accounts that allow it. */
export function Analytics() {
  const { data: session, isPending, error } = authClient.useSession();
  const user = session?.user;

  useEffect(() => {
    if (isPending || error) return;
    if (!user) {
      setUsageSharing(true);
      return;
    }
    let isStale = false;
    fetchUsageSharing().then(
      (on) => {
        if (!isStale) setUsageSharing(on, user);
      },
      // Unknown, so it stays off
      () => {},
    );
    return () => {
      isStale = true;
    };
  }, [user, isPending, error]);

  return null;
}
