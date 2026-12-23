"use client";

import { Button, Card } from "@heroui/react";
import type { StopLink } from "@web/lib/email-stop";
import { useState, useTransition } from "react";
import { stopEmailsAction } from "../actions";

export function StopEmails({ link, topic }: { link: StopLink; topic: string }) {
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<"stopped" | "failed" | null>(null);

  const stop = () =>
    startTransition(async () => {
      try {
        const { ok } = await stopEmailsAction(link);
        setResult(ok ? "stopped" : "failed");
      } catch {
        setResult("failed");
      }
    });

  const isStopped = result === "stopped";

  return (
    <>
      {/* The same element before and after, so screen readers announce the change */}
      <Card.Header role="status">
        <Card.Title>
          {isStopped ? "Emails stopped" : "Stop these emails?"}
        </Card.Title>
        <Card.Description>
          You won't get emails about {topic}.{" "}
          {isStopped
            ? "You can turn them back on in Settings, under Notifications."
            : "Your other alerts stay as they are."}
        </Card.Description>
      </Card.Header>
      {isStopped ? null : (
        <Card.Content className="gap-4">
          {result === "failed" ? (
            <p role="alert" className="text-danger text-sm">
              Couldn't stop the emails. Try again.
            </p>
          ) : null}
          <Button fullWidth isPending={isPending} onPress={stop}>
            Stop emails
          </Button>
        </Card.Content>
      )}
    </>
  );
}
