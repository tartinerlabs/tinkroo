import { Chip, Skeleton } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import { getAccount, listDevices } from "@web/lib/data/settings/account";
import { UserRound } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { DeviceRows } from "./components/device-rows";
import { DisplayChoice } from "./components/display-choice";
import { LeavingRows } from "./components/leaving-rows";
import { ProfileRows } from "./components/profile-rows";

export const metadata: Metadata = { title: "Account" };

export default function AccountSettingsPage() {
  return (
    <SettingsPage title="Account">
      <SettingsGroup title="Profile">
        <Suspense fallback={<Skeleton className="h-48" />}>
          <Profile />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Display" note="Only changes this browser.">
        <DisplayChoice />
      </SettingsGroup>
      <SettingsGroup title="Logging in">
        <ItemCard>
          <ItemCard.Icon>
            <UserRound aria-hidden="true" />
          </ItemCard.Icon>
          <ItemCard.Content>
            <ItemCard.Title>Google</ItemCard.Title>
            <ItemCard.Description>
              <Suspense fallback={<Skeleton className="h-4 w-32 rounded" />}>
                <Email />
              </Suspense>
            </ItemCard.Description>
          </ItemCard.Content>
          <ItemCard.Action>
            <Chip color="success" size="sm">
              Connected
            </Chip>
          </ItemCard.Action>
        </ItemCard>
      </SettingsGroup>
      <SettingsGroup
        title="Where you’re logged in"
        note="See one you don’t know? Log it out, then change your Google password. It can take up to 30 minutes for a device to log out. The Tinkroo app shows as your phone’s web browser."
      >
        <Suspense fallback={<Skeleton className="h-32" />}>
          <Devices />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Leaving">
        <LeavingRows />
      </SettingsGroup>
    </SettingsPage>
  );
}

async function Profile() {
  return <ProfileRows {...(await getAccount())} />;
}

async function Email() {
  return (await getAccount()).email;
}

async function Devices() {
  return <DeviceRows devices={await listDevices()} />;
}
