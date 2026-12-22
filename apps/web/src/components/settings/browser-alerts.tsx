"use client";

import { Button, Skeleton } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { useBrowserAlerts } from "@web/lib/browser-alerts";

const EXPLAIN: Record<ReturnType<typeof useBrowserAlerts>["state"], string> = {
  checking: "Turn this on in each browser you use.",
  off: "Turn this on in each browser you use.",
  on: "On. Turn this on in each browser you use.",
  blocked:
    "Blocked. Allow notifications for Tinkroo in your browser's settings, then reload this page.",
  unsupported: "This browser can't show alerts. Try another one.",
  needsHomeScreen:
    "Add Tinkroo to your Home Screen first: tap Share, then Add to Home Screen. Open it from there and turn this on.",
};

/** The row that turns alerts on or off in this browser. */
export function BrowserAlerts() {
  const { state, isPending, turnOn, turnOff } = useBrowserAlerts();
  return (
    <ItemCard>
      <ItemCard.Content>
        <ItemCard.Title className="whitespace-normal">
          Show alerts in this browser
        </ItemCard.Title>
        <ItemCard.Description className="whitespace-normal" role="status">
          {EXPLAIN[state]}
        </ItemCard.Description>
      </ItemCard.Content>
      <ItemCard.Action>
        {state === "checking" ? (
          <Skeleton className="h-9 w-20 rounded-full" />
        ) : state === "off" ? (
          <Button variant="secondary" isPending={isPending} onPress={turnOn}>
            Turn on
          </Button>
        ) : state === "on" ? (
          <Button variant="secondary" isPending={isPending} onPress={turnOff}>
            Turn off
          </Button>
        ) : null}
      </ItemCard.Action>
    </ItemCard>
  );
}
