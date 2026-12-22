"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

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
