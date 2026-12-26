"use client";

import {
  Alert,
  Button,
  Card,
  Description,
  InputOTP,
  Label,
  REGEXP_ONLY_DIGITS,
  Spinner,
  toast,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { confirmHandoverAction } from "@web/lib/actions";
import { useEffect, useRef, useState, useTransition } from "react";

type Props = {
  jobId: string;
  firstName: string;
  pieces: number;
  /** Ready to collect and not handed over yet. Until then the code field is closed. */
  isOpen: boolean;
};

/**
 * Handover: the owner types the customer's 4-digit code and the server
 * compares it. The code itself never reaches this page.
 */
export function HandoverCard({ jobId, firstName, pieces, isOpen }: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  // The refresh after success unmounts this card; move focus to the Status heading
  // once the new page state is committed
  const succeeded = useRef(false);
  useEffect(
    () => () => {
      if (succeeded.current) document.getElementById("status-heading")?.focus();
    },
    [],
  );

  const confirm = () => {
    if (code.length !== 4) return;
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await confirmHandoverAction(jobId, code);
        if (result.ok) {
          succeeded.current = true;
          toast.success("Handed over");
        } else if (
          result.code === "wrong_code" ||
          result.code === "invalid_input"
        ) {
          setError(result.error);
        } else {
          // The job changed underneath (cancelled, already handed over);
          // the refresh may remove this card, so report it where it stays visible
          toast.danger(result.error);
        }
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Check your connection and try again.");
      }
    });
  };

  return (
    <Card role="region" aria-labelledby="handover-heading">
      <Card.Header>
        <Card.Title id="handover-heading">Handover</Card.Title>
        <Card.Description>
          {pieces === 1 ? (
            "Hand over the piece."
          ) : (
            <>
              Hand over all{" "}
              <span className="font-mono tabular-nums">{pieces}</span> pieces
              together.
            </>
          )}{" "}
          {firstName} shows you one 4-digit code for the whole order. Enter it
          to finish.
        </Card.Description>
      </Card.Header>

      <Card.Content>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
        >
          <div className="flex flex-col gap-2">
            <Label id="code-label">Pickup code</Label>
            <InputOTP
              aria-labelledby="code-label"
              aria-describedby="code-help"
              autoComplete="one-time-code"
              maxLength={4}
              pattern={REGEXP_ONLY_DIGITS}
              value={code}
              onChange={(value) => {
                setCode(value);
                setError(undefined);
              }}
              isInvalid={Boolean(error)}
              isDisabled={!isOpen || isPending}
            >
              <InputOTP.Group>
                <InputOTP.Slot index={0} />
                <InputOTP.Slot index={1} />
                <InputOTP.Slot index={2} />
                <InputOTP.Slot index={3} />
              </InputOTP.Group>
            </InputOTP>
            <Description id="code-help">
              {isOpen
                ? `Ask ${firstName} to show the 4-digit code on their order page.`
                : "Opens once the order is ready to collect."}
            </Description>
            <div aria-live="polite">
              {error && (
                <Alert status="danger" className="mt-2">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{error}</Alert.Title>
                  </Alert.Content>
                </Alert>
              )}
            </div>
          </div>

          {isOpen && (
            <Button
              type="submit"
              fullWidth
              isDisabled={code.length !== 4}
              isPending={isPending}
            >
              {({ isPending }) => (
                <>
                  {isPending && <Spinner color="current" size="sm" />}
                  Confirm handover
                </>
              )}
            </Button>
          )}
        </form>
      </Card.Content>
    </Card>
  );
}
