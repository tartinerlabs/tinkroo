"use client";

import { RouterProvider, ToastProvider } from "@heroui/react";
import { authClient } from "@web/lib/auth-client";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { ThemeProvider } from "next-themes";
import posthog from "posthog-js";
import { type ReactNode, useEffect } from "react";

/**
 * Light or dark from the device, as in the app (no switch). Each area sets it
 * in its own layout or page, since the root layout can't know the address
 * without blocking prerendering: the signed-in pages follow the device, and
 * the marketing pages pass `light` to keep their designed look.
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

/** App-wide HeroUI setup: client-side routing for HeroUI links, and one toast region. */
export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const user = session?.user;

  // Ties PostHog events to the signed-in account (Google login lands via redirect).
  useEffect(() => {
    if (user) posthog.identify(user.id, { email: user.email, name: user.name });
  }, [user]);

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
