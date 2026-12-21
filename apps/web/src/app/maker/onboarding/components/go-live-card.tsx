"use client";

import { Alert, AlertDialog, Button, Card, Switch } from "@heroui/react";
import { AlertSettings } from "@web/app/maker/requests/components/alert-settings";
import { serializeRequests } from "@web/app/maker/requests/search-params";
import { setAcceptingJobsAction } from "@web/lib/actions";
import { useOptimistic, useState, useTransition } from "react";

type Props = {
  canGoLive: boolean;
  acceptingJobs: boolean;
  area: string;
  /** Email alerts on or off; null hides the alert settings. */
  emailAlerts: boolean | null;
};

export function GoLiveCard({
  canGoLive,
  acceptingJobs,
  area,
  emailAlerts,
}: Props) {
  // Shows the new value while saving; the server's value takes over after
  const [on, setOn] = useOptimistic(acceptingJobs);
  const [error, setError] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Turning it off asks first
  function change(next: boolean) {
    if (next) apply(true);
    else setConfirmOff(true);
  }

  function apply(next: boolean) {
    setError(null);
    startTransition(async () => {
      setOn(next);
      // Turning on goes to the requests board
      const result = await setAcceptingJobsAction(
        next,
        next ? serializeRequests("/maker/requests", { live: true }) : undefined,
      );
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <Card>
      <section aria-labelledby="live-h" className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 id="live-h" className="font-semibold text-lg">
              Accept new requests
            </h2>
            <p className="mt-1 text-muted text-sm">
              {on && !canGoLive
                ? "You're taking requests. Finish setting up how you get paid so we can pay you for jobs."
                : canGoLive
                  ? `Turn on to let customers near ${area} pick you. Turn it off any time, like when you're away or your printers are busy.`
                  : "Turns on after your details, printers (each with a photo), filament, pickup area, prices and payouts are set up."}
            </p>
          </div>
          <Switch
            aria-labelledby="live-h"
            isSelected={on}
            isDisabled={(!canGoLive && !on) || isPending}
            onChange={change}
          >
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </div>
        {error && (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                {on ? "Not turned off" : "Not turned on"}
              </Alert.Title>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        )}
      </section>
      {emailAlerts !== null && (
        <div className="mt-6 border-t border-separator pt-6">
          <AlertSettings
            emailAlerts={emailAlerts}
            footnote="Turn on opens your browser's permission prompt. Change either one any time in Profile."
          />
        </div>
      )}
      <AlertDialog.Backdrop isOpen={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="sm:max-w-sm">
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
    </Card>
  );
}
