"use client";

import {
  Alert,
  Button,
  Description,
  Label,
  ListBox,
  Select,
  Spinner,
  toast,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { changePickupWindowAction } from "@web/lib/actions";
import { useState, useTransition } from "react";

type Props = {
  jobId: string;
  windows: string[];
  currentWindow: string;
  customerName: string;
};

/** Pick a new pickup window for a job that is waiting to be collected. */
export function ChangePickupForm({
  jobId,
  windows,
  currentWindow,
  customerName,
}: Props) {
  const [pickupWindow, setPickupWindow] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const options = windows.filter((w) => w !== currentWindow);

  const change = () => {
    if (!pickupWindow) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await changePickupWindowAction(jobId, pickupWindow);
        if (result.ok) {
          setPickupWindow(null);
          toast.success(`Pickup time changed. ${customerName} can see it.`);
        } else {
          setError(result.error);
        }
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Check your connection and try again.");
      }
    });
  };

  return (
    <div>
      <div className="flex flex-col gap-4">
        <Select
          fullWidth
          placeholder="Choose a new pickup window"
          value={pickupWindow}
          onChange={(value) =>
            setPickupWindow(typeof value === "string" ? value : null)
          }
          isDisabled={isPending}
        >
          <Label>Change pickup time</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Description>
            {customerName} sees the new time in chat. Agree it with them there
            first.
          </Description>
          <Select.Popover>
            <ListBox>
              {options.map((w) => (
                <ListBox.Item key={w} id={w} textValue={w}>
                  <span className="tabular-nums">{w}</span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        <Button
          fullWidth
          variant="secondary"
          isDisabled={!pickupWindow}
          isPending={isPending}
          onPress={change}
        >
          {({ isPending }) => (
            <>
              {isPending && <Spinner color="current" size="sm" />}
              Change pickup time
            </>
          )}
        </Button>
      </div>
      <div aria-live="polite">
        {error && (
          <Alert status="danger" className="mt-4">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{error}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
      </div>
    </div>
  );
}
