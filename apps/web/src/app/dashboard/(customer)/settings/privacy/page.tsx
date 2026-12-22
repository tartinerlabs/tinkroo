import { buttonVariants, Separator, Skeleton } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import {
  getShareUsage,
  getWhatOthersSee,
  listBlockedPeople,
} from "@web/lib/data/settings/privacy";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BlockedPeopleRows } from "./components/blocked-people-rows";
import { ShareUsageRow } from "./components/share-usage-row";

export const metadata: Metadata = { title: "Privacy and safety" };

export default function PrivacySettingsPage() {
  return (
    <SettingsPage title="Privacy and safety">
      <SettingsGroup title="What others see">
        <Suspense fallback={<Skeleton className="h-16" />}>
          <WhatOthersSee />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup
        title="Blocked people"
        note="Blocked people can’t send you requests, accept yours or message you. Block someone from their chat."
      >
        <Suspense fallback={<Skeleton className="h-16" />}>
          <BlockedPeople />
        </Suspense>
      </SettingsGroup>
      <SettingsGroup title="Your data">
        <Suspense fallback={<Skeleton className="h-16" />}>
          <ShareUsage />
        </Suspense>
        <Separator />
        <ItemCard>
          <ItemCard.Content>
            <ItemCard.Title>Download your data</ItemCard.Title>
            <ItemCard.Description className="whitespace-normal">
              Your orders, chats, saved models, payments and settings in one
              file. Photos and model files aren’t included.
            </ItemCard.Description>
          </ItemCard.Content>
          <ItemCard.Action>
            {/* A plain link: the browser downloads the file, or asks to log in */}
            <a
              href="/api/my-data"
              className={buttonVariants({ variant: "tertiary" })}
            >
              Download
            </a>
          </ItemCard.Action>
        </ItemCard>
      </SettingsGroup>
    </SettingsPage>
  );
}

async function WhatOthersSee() {
  const { name, area, maker } = await getWhatOthersSee();
  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>Makers see</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            Your area{area ? ` (${area})` : ""} and how far away you are. Once
            they accept, your name ({name}). Never your email or postal code.
          </ItemCard.Description>
        </ItemCard.Content>
      </ItemCard>
      {maker ? (
        <>
          <Separator />
          <ItemCard>
            <ItemCard.Content>
              <ItemCard.Title>Customers see</ItemCard.Title>
              <ItemCard.Description className="whitespace-normal">
                Your names ({maker.displayName} and {name}), area
                {maker.area ? ` (${maker.area})` : ""}, experience, hours,
                printers and colours. Your pickup postal code only after you
                accept their order.
              </ItemCard.Description>
            </ItemCard.Content>
          </ItemCard>
        </>
      ) : null}
    </>
  );
}

async function BlockedPeople() {
  return <BlockedPeopleRows people={await listBlockedPeople()} />;
}

async function ShareUsage() {
  return <ShareUsageRow shareUsage={await getShareUsage()} />;
}
