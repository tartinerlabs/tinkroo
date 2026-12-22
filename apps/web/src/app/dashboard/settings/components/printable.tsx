"use client";

import { Button, buttonVariants } from "@heroui/react";
import { BrandLogo } from "@web/components/brand-logo";
import { DeviceTheme } from "@web/components/device-theme";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

/**
 * A page made for paper, without the app around it: always light, and only the
 * document prints. Saving as a PDF is a choice in the browser's print dialog.
 */
export function Printable({
  back,
  children,
}: {
  back: { href: Route; label: string };
  children: ReactNode;
}) {
  return (
    <DeviceTheme light>
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 p-6 print:max-w-none print:p-0">
        <div className="flex flex-wrap justify-between gap-2 print:hidden">
          <Link
            href={back.href}
            className={buttonVariants({ variant: "tertiary" })}
          >
            {back.label}
          </Link>
          <Button onPress={() => window.print()}>Print or save as PDF</Button>
        </div>
        <BrandLogo />
        {children}
      </main>
    </DeviceTheme>
  );
}
