import { buttonVariants, Separator, Skeleton } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { SettingsGroup } from "@web/components/settings/settings-group";
import { SettingsPage } from "@web/components/settings/settings-page";
import {
  getWhatOthersSee,
  listBlockedPeople,
} from "@web/lib/data/settings/privacy";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BlockedPeopleRows } from "./components/blocked-people-rows";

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
        <ItemCard>
          <ItemCard.Content>
            <ItemCard.Title>Download your data</ItemCard.Title>
            <ItemCard.Description className="whitespace-normal">
              Orders, chats, saved models and payments, in one file.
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
            {[area, "how far away you are"].filter(Boolean).join(" and ")}. Once
            they accept, {name}. Never your email or postal code.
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
                {maker.displayName}, {name}, your area, experience, hours,
                printers and colours. Your postal code only after you accept.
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
