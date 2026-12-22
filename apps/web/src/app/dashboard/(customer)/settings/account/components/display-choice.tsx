"use client";

import { Radio, RadioGroup } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const CHOICES = [
  { value: "system", label: "Same as this device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const subscribe = () => () => {};

export function DisplayChoice() {
  const { theme, setTheme } = useTheme();
  // The server can't know this browser's choice: nothing is picked until
  // hydrated, so both draw the same
  const isHydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <ItemCard className="py-2!">
      <RadioGroup
        aria-label="Light or dark"
        className="*:data-[slot=radio]:mt-0!"
        variant="secondary"
        value={isHydrated ? (theme ?? "system") : null}
        onChange={setTheme}
      >
        {CHOICES.map(({ value, label }) => (
          <Radio key={value} value={value}>
            <Radio.Content className="min-h-12 gap-4 text-base">
              <Radio.Control className="size-5">
                <Radio.Indicator />
              </Radio.Control>
              {label}
            </Radio.Content>
          </Radio>
        ))}
      </RadioGroup>
    </ItemCard>
  );
}
