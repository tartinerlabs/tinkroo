"use client";

import { Alert, AlertDialog, Button, Label, Link, Switch } from "@heroui/react";
import { setAcceptingJobsAction } from "@web/lib/actions";
import { useOptimistic, useState } from "react";
import { SaveError, SaveStatus, useAutosave } from "./autosave";

type Props = { initialOn: boolean; canGoLive: boolean };

export function ProfileHeader({ initialOn, canGoLive }: Props) {
  // Shows the new value while saving; the server's value takes over after
  const [on, setOn] = useOptimistic(initialOn);
  const [confirmOff, setConfirmOff] = useState(false);
  const { isPending, saved, error, save } = useAutosave();

  // Turning it off asks first
  function change(next: boolean) {
    if (next) apply(true);
    else setConfirmOff(true);
  }

  function apply(next: boolean) {
    save(() => {
      setOn(next);
      return setAcceptingJobsAction(next);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold text-2xl">Profile and stock</h1>
          <p className="mt-1 text-muted text-sm">
            {on
              ? "Customers near you see you when they choose a Maker."
              : "Paused. Customers won’t see you while Accept new requests is off."}{" "}
            Changes save automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SaveStatus isPending={isPending} saved={saved} />
          <Switch
            isSelected={on}
            isDisabled={!canGoLive && !on}
            onChange={change}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
              <Label className="font-medium">Accept new requests</Label>
            </Switch.Content>
          </Switch>
        </div>
      </div>
      {!canGoLive && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Setup isn’t finished</Alert.Title>
            <Alert.Description>
              Finish your details, printers, filament, pickup area, prices and
              payouts to turn this on.{" "}
              <Link href="/dashboard/onboarding">Finish setup</Link>
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      <SaveError error={error} />
      <AlertDialog.Backdrop isOpen={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-md">
            <AlertDialog.Header>
              <AlertDialog.Icon status="warning" />
              <AlertDialog.Heading>
                Stop accepting new requests?
              </AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>
                Customers won't be able to pick you. Requests already waiting
                stay until they expire, and jobs you've accepted aren't
                affected.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button slot="close" variant="tertiary">
                Keep accepting
              </Button>
              <Button
                variant="danger"
                onPress={() => {
                  setConfirmOff(false);
                  apply(false);
                }}
              >
                Stop accepting
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </div>
  );
}
