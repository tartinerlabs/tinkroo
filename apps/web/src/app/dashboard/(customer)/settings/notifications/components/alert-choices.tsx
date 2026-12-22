"use client";

import { Checkbox, Separator } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { SettingsGroup } from "@web/components/settings/settings-group";
import type { NotificationSettings } from "@web/lib/data/settings/notifications";
import {
  type AlertChannel,
  type AlertKind,
  JOB_ALERTS,
  ORDER_ALERTS,
} from "@web/lib/data/settings/types";
import { Fragment, useOptimistic } from "react";
import { setAlertAction } from "../actions";

const ALERTS: Record<AlertKind, { title: string; description?: string }> = {
  accepted: {
    title: "A Maker accepts",
    description: "So you can pay and printing can start",
  },
  requestEnded: {
    title: "A request ends",
    description: "It expired, or the Maker can't finish it",
  },
  ready: { title: "Ready for pickup", description: "With the pickup time" },
  makerMessage: { title: "Messages from Makers" },
  newRequest: {
    title: "New print requests",
    description: "The first Maker to accept gets it",
  },
  customerPaid: {
    title: "A customer pays",
    description: "You can start printing",
  },
  customerCancelled: { title: "A customer cancels" },
  customerMessage: { title: "Messages from customers" },
};

const CHANNEL: Record<AlertChannel, string> = { phone: "Phone", web: "Web" };

/** Where each kind of alert arrives: a tick per place, saved at once. */
export function AlertChoices({
  alerts: saved,
  isMaker,
  canPushToWeb,
}: Pick<NotificationSettings, "alerts" | "isMaker" | "canPushToWeb">) {
  const { error, save } = useAutosave();
  // Goes back to the saved choices by itself when saving fails
  const [alerts, change] = useOptimistic(
    saved,
    (current, { kind, channel, on }: Parameters<typeof setAlertAction>[0]) => ({
      ...current,
      [kind]: { ...current[kind], [channel]: on },
    }),
  );
  const channels: AlertChannel[] = canPushToWeb ? ["phone", "web"] : ["phone"];

  const rows = (kinds: readonly AlertKind[]) => (
    <>
      <div
        aria-hidden="true"
        className="flex justify-end gap-2 px-4 pt-2 text-muted text-sm"
      >
        {channels.map((channel) => (
          <span key={channel} className="w-11 text-center">
            {CHANNEL[channel]}
          </span>
        ))}
      </div>
      {kinds.map((kind, i) => (
        <Fragment key={kind}>
          {i > 0 ? <Separator /> : null}
          <ItemCard>
            <ItemCard.Content>
              <ItemCard.Title className="whitespace-normal">
                {ALERTS[kind].title}
              </ItemCard.Title>
              {ALERTS[kind].description ? (
                <ItemCard.Description className="whitespace-normal">
                  {ALERTS[kind].description}
                </ItemCard.Description>
              ) : null}
            </ItemCard.Content>
            <ItemCard.Action className="flex gap-2">
              {channels.map((channel) => (
                <Checkbox
                  key={channel}
                  aria-label={`${ALERTS[kind].title}: ${CHANNEL[channel]}`}
                  variant="secondary"
                  isSelected={alerts[kind][channel]}
                  onChange={(on) =>
                    save(() => {
                      change({ kind, channel, on });
                      return setAlertAction({ kind, channel, on });
                    })
                  }
                >
                  <Checkbox.Content className="size-11 justify-center">
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                  </Checkbox.Content>
                </Checkbox>
              ))}
            </ItemCard.Action>
          </ItemCard>
        </Fragment>
      ))}
    </>
  );

  return (
    <>
      <SaveError error={error} />
      <SettingsGroup
        title="Your orders"
        note="Order updates always show under the bell too."
      >
        {rows(ORDER_ALERTS)}
      </SettingsGroup>
      {isMaker ? (
        <SettingsGroup title="Your print jobs">
          {rows(JOB_ALERTS)}
        </SettingsGroup>
      ) : null}
    </>
  );
}
