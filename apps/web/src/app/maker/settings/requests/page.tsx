import { Separator, Skeleton } from "@heroui/react";
import { LinkRow } from "@web/components/settings/link-row";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { getOnboarding, getOwnerProfile } from "@web/lib/data";
import { getRequestSettings } from "@web/lib/data/settings/requests";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AcceptRows } from "./components/accept-rows";
import { AvailabilityRows } from "./components/availability-rows";
import { WantedRows } from "./components/wanted-rows";

export const metadata: Metadata = { title: "Print requests" };

export default function RequestsSettingsPage() {
  return (
    <SettingsPage title="Print requests">
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <PrintRequests />
      </Suspense>
    </SettingsPage>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function PrintRequests() {
  const [settings, { canGoLive }, profile] = await Promise.all([
    getRequestSettings(),
    getOnboarding(),
    getOwnerProfile(),
  ]);
  if (!settings) redirect("/maker/onboarding");
  const materials = profile.stock.filter((s) => s.colours.length > 0).length;

  return (
    <>
      <SettingsGroup title="Availability">
        <AvailabilityRows settings={settings} canGoLive={canGoLive} />
      </SettingsGroup>
      <SettingsGroup
        title="Requests you want"
        note="You won’t be offered requests outside these. If we can’t work out a price for an order, you may still be offered it."
      >
        <WantedRows settings={settings} />
      </SettingsGroup>
      <SettingsGroup title="When you accept">
        <AcceptRows settings={settings} />
      </SettingsGroup>
      <SettingsGroup title="Your Maker profile">
        <LinkRow
          href="/maker/profile#printers"
          title="Printers"
          description={plural(profile.printers.length, "printer")}
        />
        <Separator />
        <LinkRow
          href="/maker/profile#filament"
          title="Filament"
          description={plural(materials, "material")}
        />
        <Separator />
        <LinkRow href="/maker/profile#prices" title="Prices" />
        <Separator />
        <LinkRow
          href="/maker/profile#pickup"
          title="Pickup place"
          description={profile.area || undefined}
        />
        <Separator />
        <LinkRow
          href="/maker/profile#about"
          title="Name, experience and hours"
        />
        <Separator />
        <LinkRow
          href="/maker/profile#preview"
          title="See your profile as a customer"
        />
      </SettingsGroup>
    </>
  );
}
