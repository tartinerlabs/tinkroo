"use client";

import { Label, Radio, RadioGroup } from "@heroui/react";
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
    <ItemCard>
      <RadioGroup
        variant="secondary"
        value={isHydrated ? (theme ?? "system") : null}
        onChange={setTheme}
      >
        <Label>How Tinkroo looks</Label>
        {CHOICES.map(({ value, label }) => (
          <Radio key={value} value={value}>
            <Radio.Content>
              <Radio.Control>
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
