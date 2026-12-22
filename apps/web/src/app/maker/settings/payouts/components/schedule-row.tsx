"use client";

import { ListBox, Select } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import type { PayoutSchedule } from "@web/lib/payouts";
import { useOptimistic } from "react";
import { changePayoutScheduleAction } from "../actions";

const SCHEDULES: { id: PayoutSchedule; label: string; when: string }[] = [
  { id: "daily", label: "Every day", when: "As soon as each payment is ready" },
  { id: "weekly", label: "Every week", when: "On Fridays" },
  { id: "monthly", label: "Every month", when: "On the 1st" },
];

/** How often Stripe pays the Maker's bank, saved at once. */
export function ScheduleRow({ schedule }: { schedule: PayoutSchedule | null }) {
  const { error, save } = useAutosave();
  // Goes back to the saved choice by itself when saving fails
  const [value, setValue] = useOptimistic(schedule);

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title>Pay me</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            {SCHEDULES.find((s) => s.id === value)?.when ??
              "Choose how often your bank is paid"}
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Select
            aria-label="Pay me"
            variant="secondary"
            className="w-40"
            placeholder="Choose"
            value={value}
            onChange={(key) => {
              const next = SCHEDULES.find((s) => s.id === key)?.id;
              if (next && next !== value)
                save(() => {
                  setValue(next);
                  return changePayoutScheduleAction(next);
                });
            }}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {SCHEDULES.map(({ id, label }) => (
                  <ListBox.Item key={id} id={id} textValue={label}>
                    {label}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </ItemCard.Action>
      </ItemCard>
      <SaveError error={error} />
    </>
  );
}
