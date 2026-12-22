import { Separator, Skeleton } from "@heroui/react";
import { LinkRow } from "@web/components/settings/link-row";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { getOnboarding, getOrderOptions } from "@web/lib/data";
import { getOrderingSettings } from "@web/lib/data/settings/ordering";
import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AskOthersRow,
  TravelRow,
  UsualRows,
} from "./components/ordering-choices";
import { PostalCodeRow } from "./components/postal-code-row";

export const metadata: Metadata = { title: "Ordering" };

export default function OrderingSettingsPage() {
  return (
    <SettingsPage title="Ordering">
      <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
        <Ordering />
      </Suspense>
    </SettingsPage>
  );
}

async function Ordering() {
  const [settings, options, { canGoLive, acceptingJobs }] = await Promise.all([
    getOrderingSettings(),
    getOrderOptions(),
    getOnboarding(),
  ]);
  return (
    <>
      <SettingsGroup
        title="Near you"
        note="Makers see your area, never your postal code."
      >
        <PostalCodeRow pickup={settings.pickup} />
        <Separator />
        <TravelRow travelKm={settings.travelKm} />
      </SettingsGroup>
      <SettingsGroup
        title="Your usual choices"
        note="Filled in when you add a model. You can change them each time."
      >
        <UsualRows
          usualMaterial={settings.usualMaterial}
          usualColourId={settings.usualColourId}
          materials={options.materials}
          palette={options.palette}
        />
      </SettingsGroup>
      <SettingsGroup
        title="If no Maker accepts"
        note={
          settings.askOtherMakers && !settings.pickup
            ? "Add your postal code above, so we can find the Makers nearest you."
            : undefined
        }
      >
        <AskOthersRow askOtherMakers={settings.askOtherMakers} />
      </SettingsGroup>
      {canGoLive || acceptingJobs ? null : (
        <SettingsGroup title="Print for others">
          <LinkRow
            href="/maker/onboarding"
            title="Have a 3D printer?"
            description="Print for people near you and get paid."
          />
        </SettingsGroup>
      )}
    </>
  );
}
