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

const SCHEDULES: { id: PayoutSchedule; label: string }[] = [
  { id: "daily", label: "Every day" },
  { id: "weekly", label: "Every week" },
  { id: "monthly", label: "Every month" },
];

/** How often Stripe pays the Maker's bank, saved at once. */
export function ScheduleRow({ schedule }: { schedule: PayoutSchedule | null }) {
  const { error, save } = useAutosave();
  // Goes back to the saved choice by itself when saving fails
  const [value, setValue] = useOptimistic(schedule);

  return (
    <>
      <ItemCard className="max-sm:flex-col max-sm:items-start">
        <ItemCard.Content>
          <ItemCard.Title>Pay me</ItemCard.Title>
        </ItemCard.Content>
        <ItemCard.Action className="max-sm:ms-0 max-sm:ps-0">
          <Select
            aria-label="Pay me"
            variant="secondary"
            className="w-46"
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
