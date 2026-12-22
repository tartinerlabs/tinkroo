"use client";

import { RouterProvider, ToastProvider } from "@heroui/react";
import { authClient } from "@web/lib/auth-client";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { ThemeProvider } from "next-themes";
import posthog from "posthog-js";
import { type ReactNode, useEffect } from "react";

/**
 * Light or dark from the device, unless they picked one in Settings (kept in
 * this browser by next-themes). Each area sets it in its own layout or page,
 * since the root layout can't know the address without blocking prerendering:
 * the signed-in pages follow the choice, and the marketing pages pass `light`
 * to keep their designed look.
 */
export function DeviceTheme({
  light = false,
  children,
}: {
  light?: boolean;
  children: ReactNode;
}) {
  return (
    <ThemeProvider
      attribute={["class", "data-theme"]}
      enableSystem
      disableTransitionOnChange
      forcedTheme={light ? "light" : undefined}
    >
      {children}
    </ThemeProvider>
  );
}

/**
 * Turns PostHog on for this account, tied to it, or off in this browser. The
 * choice stays in the browser until logout, which resets PostHog.
 */
export function applyShareUsage(
  user: { id: string; email: string; name: string },
  on: boolean,
) {
  // Not running without a project token
  if (!posthog.__loaded) return;
  if (!on) {
    posthog.opt_out_capturing();
    return;
  }
  if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing();
  posthog.identify(user.id, { email: user.email, name: user.name });
}

/** Reads the account's "Help improve Tinkroo" setting through the tRPC route. */
async function fetchShareUsage() {
  const res = await fetch("/api/trpc/settings.privacy.shareUsage");
  if (!res.ok) throw new Error(`Couldn't read the setting (${res.status})`);
  const body: { result: { data: boolean } } = await res.json();
  return body.result.data;
}

/** App-wide HeroUI setup: client-side routing for HeroUI links, and one toast region. */
export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const { id, email, name } = session?.user ?? {};

  // Ties PostHog events to the signed-in account (Google login lands via
  // redirect), or stops them if the account said so.
  useEffect(() => {
    if (!id || !email || !name || !posthog.__loaded) return;
    let cancelled = false;
    fetchShareUsage().then(
      (on) => {
        if (!cancelled) applyShareUsage({ id, email, name }, on);
      },
      // Unknown: don't tie anything to the account
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [id, email, name]);

  return (
    <RouterProvider
      navigate={(path, routerOptions) =>
        router.push(path as Route, routerOptions)
      }
    >
      {children}
      <ToastProvider placement="top end" />
    </RouterProvider>
  );
}
