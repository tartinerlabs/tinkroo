"use client";

import { ListBox, Select } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import type { ActionResult } from "@web/lib/data/types";
import { useOptimistic } from "react";

/** A setting picked from a short list, saved at once. */
export function ChoiceRow<T extends string | number>({
  title,
  description,
  none,
  value,
  choices,
  onSave,
}: {
  title: string;
  description?: string;
  /** What null is called, e.g. "No limit". */
  none: string;
  value: T | null;
  choices: { value: T; label: string }[];
  onSave: (value: T | null) => Promise<ActionResult>;
}) {
  // Shows the new choice while saving; the server's takes over after
  const [current, setCurrent] = useOptimistic(value);
  const { error, save } = useAutosave();
  const options = [{ value: null, label: none }, ...choices];

  return (
    <>
      <ItemCard className="max-sm:flex-col max-sm:items-start">
        <ItemCard.Content>
          <ItemCard.Title className="whitespace-normal">{title}</ItemCard.Title>
          {description ? (
            <ItemCard.Description className="whitespace-normal">
              {description}
            </ItemCard.Description>
          ) : null}
        </ItemCard.Content>
        <ItemCard.Action className="max-sm:ms-0 max-sm:ps-0">
          <Select
            aria-label={title}
            className="w-46"
            value={String(current)}
            onChange={(key) => {
              const next = options.find((o) => String(o.value) === key);
              if (!next || next.value === current) return;
              save(() => {
                setCurrent(() => next.value);
                return onSave(next.value);
              });
            }}
          >
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {options.map((o) => (
                  <ListBox.Item
                    key={String(o.value)}
                    id={String(o.value)}
                    textValue={o.label}
                  >
                    {o.label}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </ItemCard.Action>
      </ItemCard>
      {error ? (
        <div className="px-4 pb-4">
          <SaveError error={error} />
        </div>
      ) : null}
    </>
  );
}
