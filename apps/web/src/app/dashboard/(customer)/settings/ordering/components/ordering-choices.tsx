"use client";

import { Separator, Switch } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { ChoiceRow } from "@web/components/settings/choice-row";
import { TRAVEL_KM } from "@web/lib/data/settings/choices";
import type { OrderingSettings } from "@web/lib/data/settings/ordering";
import type { Colour, Material } from "@web/lib/data/types";
import { useOptimistic } from "react";
import { updateOrderingSettingsAction } from "../actions";

export function TravelRow({ travelKm }: Pick<OrderingSettings, "travelKm">) {
  return (
    <ChoiceRow
      title="How far you’ll travel"
      description="Makers further away are hidden."
      none="Anywhere"
      value={travelKm}
      choices={TRAVEL_KM.map((km) => ({
        value: km,
        label: `Up to ${km} km`,
      }))}
      onSave={(value) => updateOrderingSettingsAction({ travelKm: value })}
    />
  );
}

export function UsualRows({
  usualMaterial,
  usualColourId,
  materials,
  palette,
}: Pick<OrderingSettings, "usualMaterial" | "usualColourId"> & {
  materials: Material[];
  palette: Colour[];
}) {
  return (
    <>
      <ChoiceRow
        title="Material"
        none="No preference"
        value={usualMaterial}
        choices={materials.map((m) => ({ value: m.id, label: m.name }))}
        onSave={(value) =>
          updateOrderingSettingsAction({ usualMaterial: value })
        }
      />
      <Separator />
      <ChoiceRow
        title="Colour"
        none="No preference"
        value={usualColourId}
        choices={palette.map((c) => ({ value: c.id, label: c.name }))}
        onSave={(value) =>
          updateOrderingSettingsAction({ usualColourId: value })
        }
      />
    </>
  );
}

export function AskOthersRow({
  askOtherMakers,
}: Pick<OrderingSettings, "askOtherMakers">) {
  const [on, setOn] = useOptimistic(askOtherMakers);
  const { error, save } = useAutosave();
  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title className="whitespace-normal">
            Ask other Makers for me
          </ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            We send your request once to the next nearest Makers. You still pay
            only after one accepts.
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Switch
            size="lg"
            aria-label="Ask other Makers for me"
            isSelected={on}
            onChange={(next) =>
              save(() => {
                setOn(next);
                return updateOrderingSettingsAction({ askOtherMakers: next });
              })
            }
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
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
