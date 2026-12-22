"use client";

import { Link, Separator, Switch } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import {
  SaveError,
  useAutosave,
} from "@web/app/maker/profile/components/autosave";
import { ChoiceRow } from "@web/components/settings/choice-row";
import { setAcceptingJobsAction } from "@web/lib/actions";
import { type BreakLength, JOB_LIMITS } from "@web/lib/data/settings/choices";
import type { RequestSettings } from "@web/lib/data/settings/requests";
import { formatDay } from "@web/lib/format";
import { useOptimistic } from "react";
import { setBreakAction, updateRequestSettingsAction } from "../actions";

export function AvailabilityRows({
  settings,
  canGoLive,
}: {
  settings: RequestSettings;
  canGoLive: boolean;
}) {
  const [on, setOn] = useOptimistic(settings.acceptingJobs);
  const { error, save } = useAutosave();

  return (
    <>
      <ItemCard>
        <ItemCard.Content>
          <ItemCard.Title className="whitespace-normal">
            Take new requests
          </ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            {canGoLive || on ? (
              "Turn off to hide from customers. Jobs you’ve accepted carry on."
            ) : (
              <>
                Finish your Maker setup to turn this on.{" "}
                <Link href="/maker/onboarding" className="text-xs">
                  Finish setup
                </Link>
              </>
            )}
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <Switch
            size="lg"
            aria-label="Take new requests"
            isSelected={on}
            isDisabled={!canGoLive && !on}
            onChange={(next) =>
              save(() => {
                setOn(next);
                return setAcceptingJobsAction(next);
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
      <Separator />
      <BreakRow
        breakUntil={settings.breakUntil}
        acceptingJobs={settings.acceptingJobs}
      />
      <Separator />
      <ChoiceRow
        title="Jobs at one time"
        description="We hide you from customers while you’re full."
        none="No limit"
        value={settings.maxJobs}
        choices={JOB_LIMITS.map((n) => ({ value: n, label: `${n} jobs` }))}
        onSave={(value) => updateRequestSettingsAction({ maxJobs: value })}
      />
    </>
  );
}

const BREAKS: { value: BreakLength; label: string }[] = [
  { value: "tomorrow", label: "Until tomorrow" },
  { value: "week", label: "For 1 week" },
  { value: "fortnight", label: "For 2 weeks" },
];

function BreakRow({
  breakUntil,
  acceptingJobs,
}: Pick<RequestSettings, "breakUntil" | "acceptingJobs">) {
  const day = breakUntil && formatDay(breakUntil);
  return (
    <ChoiceRow<BreakLength | "current">
      title="Take a break"
      description={
        !day
          ? "Going away? Requests start again by themselves."
          : acceptingJobs
            ? `Requests start again on ${day}.`
            : `Your break ends on ${day}, but you won’t get requests until you turn on Take new requests.`
      }
      none="No break"
      value={day ? "current" : null}
      choices={
        // The break they're on is shown by the day it ends
        day ? [{ value: "current", label: `Until ${day}` }, ...BREAKS] : BREAKS
      }
      onSave={(value) => setBreakAction(value === "current" ? null : value)}
    />
  );
}
