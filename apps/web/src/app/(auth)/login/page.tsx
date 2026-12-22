import { Card } from "@heroui/react";
import { BrandLogo } from "@web/components/brand-logo";
import { DeviceTheme } from "@web/components/device-theme";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  DefaultLoginHeader,
  GoogleLogin,
  GoogleLoginFallback,
  LoginError,
  LoginHeader,
} from "./components/google-login";

export const metadata: Metadata = {
  title: "Log in",
  alternates: { canonical: "/login" },
};

/** Printer owners log in here before using the owner pages. */
export default function LoginPage() {
  return (
    <DeviceTheme>
      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-12">
        <Link href="/">
          <BrandLogo />
        </Link>
        <Card className="w-full max-w-sm gap-6">
          {/* Reading ?reason suspends during prerender */}
          <Suspense fallback={<DefaultLoginHeader />}>
            <LoginHeader />
          </Suspense>
          <Card.Content className="gap-4">
            {/* Reading ?error suspends during prerender */}
            <Suspense>
              <LoginError />
            </Suspense>
            <Suspense fallback={<GoogleLoginFallback />}>
              <GoogleLogin />
            </Suspense>
          </Card.Content>
        </Card>
      </main>
    </DeviceTheme>
  );
}
