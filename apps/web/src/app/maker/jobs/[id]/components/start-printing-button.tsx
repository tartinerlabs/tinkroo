"use client";

import { Alert, Button, Spinner, toast } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { startPrintingAction } from "@web/lib/actions";
import { useEffect, useRef, useState, useTransition } from "react";

export function StartPrintingButton({ jobId }: { jobId: string }) {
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

  const start = () => {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await startPrintingAction(jobId);
        if (result.ok) {
          succeeded.current = true;
          toast.success("Printing started");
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
      <Button fullWidth isPending={isPending} onPress={start}>
        {({ isPending }) => (
          <>
            {isPending && <Spinner color="current" size="sm" />}
            Start printing
          </>
        )}
      </Button>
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
