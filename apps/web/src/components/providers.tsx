"use client";

import { RouterProvider, ToastProvider } from "@heroui/react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

/** App-wide HeroUI setup: client-side routing for HeroUI links, and one toast region. */
export function Providers({ children }: { children: ReactNode }) {
  const router = useRouter();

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
