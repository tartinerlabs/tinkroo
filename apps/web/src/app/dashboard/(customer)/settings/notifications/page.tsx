import { Skeleton } from "@heroui/react";
import { BrowserAlerts } from "@web/components/settings/browser-alerts";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { getNotificationSettings } from "@web/lib/data/settings/notifications";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertChoices } from "./components/alert-choices";
import { QuietHours } from "./components/quiet-hours";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsSettingsPage() {
  return (
    <SettingsPage title="Notifications">
      <Suspense fallback={<SettingsSkeleton />}>
        <Settings />
      </Suspense>
    </SettingsPage>
  );
}

async function Settings() {
  const { quietHours, ...choices } = await getNotificationSettings();
  return (
    <>
      {choices.canPushToWeb ? (
        <SettingsGroup title="This browser">
          <BrowserAlerts />
        </SettingsGroup>
      ) : null}
      <AlertChoices {...choices} />
      <QuietHours value={quietHours} />
    </>
  );
}

function SettingsSkeleton() {
  return (
    <>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-72 rounded-2xl" />
      <Skeleton className="h-24 rounded-2xl" />
    </>
  );
}
