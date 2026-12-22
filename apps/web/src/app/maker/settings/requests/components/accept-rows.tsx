"use client";

import {
  Description,
  Label,
  Separator,
  TextArea,
  TextField,
} from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  SaveStatus,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { ChoiceRow } from "@web/components/settings/choice-row";
import { FIRST_MESSAGE_MAX, USUAL_DAYS } from "@web/lib/data/settings/choices";
import type { RequestSettings } from "@web/lib/data/settings/requests";
import { useState } from "react";
import { updateRequestSettingsAction } from "../actions";

export function AcceptRows({ settings }: { settings: RequestSettings }) {
  const [message, setMessage] = useState(settings.firstMessage);
  const { isPending, saved, error, save } = useAutosave();

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <TextField
            fullWidth
            value={message}
            onChange={setMessage}
            onBlur={() => {
              if (message.trim() === settings.firstMessage) return;
              // What they typed stays on a failure, to try again
              save(() =>
                updateRequestSettingsAction({ firstMessage: message }),
              );
            }}
          >
            <Label className="text-base">First message to the customer</Label>
            <TextArea rows={3} maxLength={FIRST_MESSAGE_MAX} />
            <Description className="text-sm">
              Sent to the chat for you. Leave it empty to send nothing.
            </Description>
          </TextField>
          <SaveStatus isPending={isPending} saved={saved} />
          <SaveError error={error} />
        </ItemCard.Content>
      </ItemCard>
      <Separator />
      <ChoiceRow
        title="Usual time to print"
        description="Fills in the ready date. You can change it."
        none="No preference"
        value={settings.usualDays}
        choices={USUAL_DAYS.map((days) => ({
          value: days,
          label:
            days === 7 ? "1 week" : `${days} ${days === 1 ? "day" : "days"}`,
        }))}
        onSave={(value) => updateRequestSettingsAction({ usualDays: value })}
      />
    </>
  );
}
