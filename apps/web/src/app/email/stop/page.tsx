import { Card, Skeleton } from "@heroui/react";
import { BrandLogo } from "@web/components/brand-logo";
import { DeviceTheme } from "@web/components/device-theme";
import { EMAIL_ALERTS } from "@web/lib/data/settings/types";
import { readStopLink } from "@web/lib/email-stop";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { StopEmails } from "./components/stop-emails";
import { loadStopEmailsSearchParams } from "./search-params";

export const metadata: Metadata = {
  title: "Stop emails",
  robots: { index: false },
};

/** Where "Stop emails about…" in an email leads. Works without logging in. */
export default function StopEmailsPage({
  searchParams,
}: PageProps<"/email/stop">) {
  return (
    <DeviceTheme>
      <main className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-12">
        <Link href="/">
          <BrandLogo />
        </Link>
        <Card className="w-full max-w-sm gap-6">
          <Suspense fallback={<Skeleton className="h-32 rounded-2xl" />}>
            <StopLinkCard searchParams={searchParams} />
          </Suspense>
        </Card>
      </main>
    </DeviceTheme>
  );
}

async function StopLinkCard({
  searchParams,
}: Pick<PageProps<"/email/stop">, "searchParams">) {
  const link = await loadStopEmailsSearchParams(searchParams);
  const stop = readStopLink(link);
  if (!stop)
    return (
      <Card.Header>
        <Card.Title>This link does not work</Card.Title>
        <Card.Description>
          Open the link in the email again. You can also{" "}
          <Link
            href="/dashboard/settings/notifications"
            className="text-link underline"
          >
            change your alerts in Settings
          </Link>
          .
        </Card.Description>
      </Card.Header>
    );
  return <StopEmails link={link} topic={EMAIL_ALERTS[stop.kind]} />;
}
