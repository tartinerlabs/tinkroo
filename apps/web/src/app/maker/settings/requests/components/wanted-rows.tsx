"use client";

import { Separator } from "@heroui/react";
import { ChoiceRow } from "@web/components/settings/choice-row";
import {
  CUSTOMER_KM,
  MOST_PIECES,
  SMALLEST_ORDER_CENTS,
} from "@web/lib/data/settings/choices";
import type { RequestSettings } from "@web/lib/data/settings/requests";
import { updateRequestSettingsAction } from "../actions";

export function WantedRows({ settings }: { settings: RequestSettings }) {
  return (
    <>
      <ChoiceRow
        title="Customers within"
        none="Any distance"
        value={settings.requestMaxKm}
        choices={CUSTOMER_KM.map((km) => ({ value: km, label: `${km} km` }))}
        onSave={(value) => updateRequestSettingsAction({ requestMaxKm: value })}
      />
      <Separator />
      <ChoiceRow
        title="Smallest order"
        description="Worked out from your prices."
        none="Any amount"
        value={settings.requestMinCents}
        choices={SMALLEST_ORDER_CENTS.map((cents) => ({
          value: cents,
          label: `S$${cents / 100}`,
        }))}
        onSave={(value) =>
          updateRequestSettingsAction({ requestMinCents: value })
        }
      />
      <Separator />
      <ChoiceRow
        title="Most pieces in one order"
        none="Any number"
        value={settings.requestMaxPieces}
        choices={MOST_PIECES.map((n) => ({ value: n, label: `${n} pieces` }))}
        onSave={(value) =>
          updateRequestSettingsAction({ requestMaxPieces: value })
        }
      />
    </>
  );
}
