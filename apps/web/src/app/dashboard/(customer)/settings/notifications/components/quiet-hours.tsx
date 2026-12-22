"use client";

import { ListBox, Select, Separator, Switch } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { SettingsGroup } from "@web/components/settings/settings-group";
import type { QuietHours as Value } from "@web/lib/data/settings/notifications";
import { Fragment, useOptimistic } from "react";
import { setQuietHoursAction } from "../actions";

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  hour,
  label: `${hour % 12 || 12}:00 ${hour < 12 ? "am" : "pm"}`,
}));

const ENDS = [
  { key: "from", other: "until", label: "From" },
  { key: "until", other: "from", label: "Until" },
] as const;

/** A time each day when alerts make no sound. */
export function QuietHours({ value: saved }: { value: Value }) {
  const { error, save } = useAutosave();
  // Goes back to the saved times by itself when saving fails
  const [value, setValue] = useOptimistic(saved);

  const change = (next: Value) =>
    save(() => {
      setValue(next);
      return setQuietHoursAction(next);
    });

  return (
    <>
      <SaveError error={error} />
      <SettingsGroup title="Quiet hours">
        <ItemCard>
          <ItemCard.Content>
            <ItemCard.Title className="whitespace-normal">
              No sounds overnight
            </ItemCard.Title>
            <ItemCard.Description className="whitespace-normal">
              Alerts still arrive, silently.
            </ItemCard.Description>
          </ItemCard.Content>
          <ItemCard.Action>
            <Switch
              size="lg"
              aria-label="No sounds overnight"
              isSelected={value.on}
              onChange={(on) => change({ ...value, on })}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </ItemCard.Action>
        </ItemCard>
        {value.on
          ? ENDS.map(({ key, other, label }) => (
              <Fragment key={key}>
                <Separator />
                <ItemCard className="max-sm:flex-col max-sm:items-start">
                  <ItemCard.Content>
                    <ItemCard.Title>{label}</ItemCard.Title>
                  </ItemCard.Content>
                  <ItemCard.Action className="max-sm:ms-0 max-sm:ps-0">
                    <Select
                      aria-label={`Quiet hours ${label.toLowerCase()}`}
                      variant="secondary"
                      className="w-46"
                      value={value[key]}
                      disabledKeys={[value[other]]}
                      onChange={(hour) => {
                        if (typeof hour === "number" && hour !== value[key])
                          change({ ...value, [key]: hour });
                      }}
                    >
                      <Select.Trigger>
                        <Select.Value />
                        <Select.Indicator />
                      </Select.Trigger>
                      <Select.Popover>
                        <ListBox>
                          {HOURS.map(({ hour, label }) => (
                            <ListBox.Item
                              key={hour}
                              id={hour}
                              textValue={label}
                            >
                              {label}
                              <ListBox.ItemIndicator />
                            </ListBox.Item>
                          ))}
                        </ListBox>
                      </Select.Popover>
                    </Select>
                  </ItemCard.Action>
                </ItemCard>
              </Fragment>
            ))
          : null}
      </SettingsGroup>
    </>
  );
}
