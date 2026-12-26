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
import { markReadyAction } from "@web/lib/actions";
import { useEffect, useRef, useState, useTransition } from "react";

type Props = {
  jobId: string;
  windows: string[];
  postalCode: string;
  customerName: string;
  modelCount: number;
  /** Models not ticked as printed yet; Mark ready waits for all of them. */
  modelsLeft: number;
};

/** Pick a pickup window, then mark the job ready. */
export function MarkReadyForm({
  jobId,
  windows,
  postalCode,
  customerName,
  modelCount,
  modelsLeft,
}: Props) {
  const [pickupWindow, setPickupWindow] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  // The refresh after success unmounts this control; move focus to the Status heading
  // once the new page state is committed
  const succeeded = useRef(false);
  useEffect(
    () => () => {
      if (succeeded.current) document.getElementById("status-heading")?.focus();
    },
    [],
  );

  const markReady = () => {
    if (!pickupWindow) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await markReadyAction(jobId, pickupWindow);
        if (result.ok) {
          succeeded.current = true;
          toast.success(
            `Marked ready. ${customerName} has your pickup window.`,
          );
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
          placeholder="Choose a pickup window"
          value={pickupWindow}
          onChange={(value) =>
            setPickupWindow(typeof value === "string" ? value : null)
          }
          isDisabled={isPending}
        >
          <Label>Pickup window</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Description>
            Marking the order ready sends this window to {customerName}. They
            already have your postal code,{" "}
            <span className="font-mono tabular-nums">{postalCode}</span>. Agree
            the exact spot in chat.
          </Description>
          <Select.Popover>
            <ListBox>
              {windows.map((w) => (
                <ListBox.Item key={w} id={w} textValue={w}>
                  <span className="tabular-nums">{w}</span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        <div className="flex flex-col gap-1">
          <Button
            fullWidth
            isDisabled={!pickupWindow || modelsLeft > 0}
            isPending={isPending}
            onPress={markReady}
            aria-describedby={modelsLeft > 0 ? "ready-help" : undefined}
          >
            {({ isPending }) => (
              <>
                {isPending && <Spinner color="current" size="sm" />}
                Mark ready
              </>
            )}
          </Button>
          {modelsLeft > 0 && (
            <p id="ready-help" className="text-sm text-muted">
              {modelCount === 1 ? (
                "Tick the model as printed first."
              ) : (
                <>
                  Tick all{" "}
                  <span className="font-mono tabular-nums">{modelCount}</span>{" "}
                  models as printed first.{" "}
                  <span className="font-mono tabular-nums">{modelsLeft}</span>{" "}
                  still to go.
                </>
              )}
            </p>
          )}
        </div>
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
