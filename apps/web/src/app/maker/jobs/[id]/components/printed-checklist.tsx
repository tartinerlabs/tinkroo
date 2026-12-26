"use client";

import { Alert, Checkbox } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { setLinePrintedAction } from "@web/lib/actions";
import type { OrderLine } from "@web/lib/data/types";
import { useOptimistic, useState, useTransition } from "react";

type Props = {
  jobId: string;
  lines: Pick<OrderLine, "id" | "name" | "quantity">[];
  printedLineIds: string[];
};

/** Tick each model off as it comes off the printer. All must be ticked before Mark ready. */
export function PrintedChecklist({ jobId, lines, printedLineIds }: Props) {
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const [printed, setPrinted] = useOptimistic(
    printedLineIds,
    (current, change: { lineId: string; on: boolean }) => [
      ...current.filter((id) => id !== change.lineId),
      ...(change.on ? [change.lineId] : []),
    ],
  );
  const doneCount = lines.filter((l) => printed.includes(l.id)).length;

  const toggle = (lineId: string, on: boolean) => {
    setError(undefined);
    startTransition(async () => {
      try {
        setPrinted({ lineId, on });
        const result = await setLinePrintedAction(jobId, lineId, on);
        if (!result.ok) setError(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  };

  return (
    <fieldset aria-busy={isPending}>
      <legend className="mb-2 flex w-full items-baseline gap-2">
        <span className="flex-1 font-medium">Printed</span>
        <span className="text-sm text-muted">
          <span className="font-mono tabular-nums">{doneCount}</span> of{" "}
          <span className="font-mono tabular-nums">{lines.length}</span>{" "}
          {lines.length === 1 ? "model" : "models"} done
        </span>
      </legend>
      <div className="flex flex-col gap-4">
        {lines.map((line) => {
          const isSelected = printed.includes(line.id);
          return (
            <Checkbox
              key={line.id}
              isSelected={isSelected}
              onChange={(on) => toggle(line.id, on)}
            >
              <Checkbox.Content className="w-full">
                <Checkbox.Control>
                  <Checkbox.Indicator />
                </Checkbox.Control>
                <span className="min-w-0 flex-1">{line.name}</span>
                <span className="font-mono text-sm whitespace-nowrap text-muted tabular-nums">
                  ×{line.quantity}
                </span>
              </Checkbox.Content>
            </Checkbox>
          );
        })}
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
    </fieldset>
  );
}
