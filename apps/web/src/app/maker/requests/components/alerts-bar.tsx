"use client";

import { Alert, Button, Link } from "@heroui/react";
import { useBrowserAlerts } from "@web/lib/browser-alerts";
import { Bell, BellOff } from "lucide-react";

/** Whether this browser shows new requests as they arrive, or a nudge to turn that on. */
export function AlertsBar({
  isWebAlertOn,
}: {
  /** Browser alerts work here, and the Maker wants them for new requests. */
  isWebAlertOn: boolean;
}) {
  const { state, isPending, turnOn } = useBrowserAlerts();
  const isOn = isWebAlertOn && state === "on";
  const canTurnOn = isWebAlertOn && state === "off";

  return (
    <Alert status="default">
      <Alert.Indicator>{isOn ? <Bell /> : <BellOff />}</Alert.Indicator>
      <Alert.Content>
        <Alert.Description>
          {isOn
            ? "New requests show an alert in this browser."
            : canTurnOn
              ? "Each request expires after 24 hours. Turn on alerts in this browser to see new ones sooner."
              : "Each request expires after 24 hours, so check here often."}
        </Alert.Description>
      </Alert.Content>
      <div className="flex shrink-0 items-center gap-2">
        {canTurnOn && (
          <Button
            size="sm"
            variant="outline"
            isPending={isPending}
            onPress={turnOn}
          >
            Turn on
          </Button>
        )}
        <Link href="/dashboard/settings/notifications" className="text-sm">
          Alert settings
        </Link>
      </div>
    </Alert>
  );
}
