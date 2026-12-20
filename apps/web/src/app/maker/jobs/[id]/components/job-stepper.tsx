"use client";

import { Stepper } from "@heroui-pro/react";
import type { JobStep } from "@web/lib/data/types";
import { formatDateTime } from "@web/lib/format";

/** Accepted → Printing → Ready → Handed over, with the current step marked. */
export function JobStepper({
  steps,
  orientation,
}: {
  steps: JobStep[];
  orientation?: "horizontal" | "vertical";
}) {
  // Every step done (handed over) puts the stepper past the end
  const current = steps.findIndex((s) => s.state !== "done");

  return (
    <Stepper
      aria-label="Order status"
      currentStep={current === -1 ? steps.length : current}
      orientation={orientation}
      size="sm"
    >
      {steps.map((step) => (
        <Stepper.Step key={step.key}>
          <Stepper.Indicator />
          <Stepper.Content>
            <Stepper.Title>{step.label}</Stepper.Title>
            {step.at && (
              <Stepper.Description className="tabular-nums">
                {formatDateTime(step.at)}
              </Stepper.Description>
            )}
          </Stepper.Content>
          <Stepper.Separator />
        </Stepper.Step>
      ))}
    </Stepper>
  );
}
