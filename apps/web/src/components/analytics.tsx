"use client";

import { authClient } from "@web/lib/auth-client";
import posthog from "posthog-js";
import { useEffect } from "react";

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;

type User = { id: string; email: string; name: string };

function startPostHog() {
  if (!token || posthog.__loaded) return;
  posthog.init(token, {
    // Proxied through next.config.ts rewrites so ad blockers don't drop events.
    api_host: "/ingest",
    ui_host: "https://eu.posthog.com",
    defaults: "2026-05-30",
    capture_exceptions: true,
  });
}

/**
 * Turns PostHog on for this account, tied to it, or off in this browser. The
 * choice stays in the browser until logout, which resets PostHog.
 */
export function applyShareUsage({ id, email, name }: User, on: boolean) {
  if (!token) return;
  startPostHog();
  if (!on) {
    // PostHog sends nothing until the next tick, so this stops it in time
    posthog.opt_out_capturing();
    return;
  }
  if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing();
  posthog.identify(id, { email, name });
}

/** The account's "Help improve Tinkroo" setting. Off if it can't be read. */
async function fetchShareUsage(): Promise<boolean> {
  try {
    const res = await fetch("/api/trpc/settings.privacy.shareUsage");
    if (!res.ok) return false;
    const body: { result: { data: boolean } } = await res.json();
    return body.result.data;
  } catch {
    return false;
  }
}

/** Starts PostHog once we know who's here and whether they allow it. */
export function Analytics() {
  const { data: session, isPending, error } = authClient.useSession();
  const { id, email, name } = session?.user ?? {};
  const isKnown = !isPending && !error;

  useEffect(() => {
    if (!token || !isKnown) return;
    if (!id || !email || !name) {
      startPostHog();
      return;
    }
    let cancelled = false;
    fetchShareUsage().then((on) => {
      if (!cancelled) applyShareUsage({ id, email, name }, on);
    });
    return () => {
      cancelled = true;
    };
  }, [isKnown, id, email, name]);

  return null;
}
