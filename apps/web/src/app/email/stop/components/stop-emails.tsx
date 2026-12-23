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
          {isStopped ? "We stopped these emails" : "Stop these emails?"}
        </Card.Title>
        <Card.Description>
          We will not send you emails about {topic}.{" "}
          {isStopped
            ? "To get them again, open Settings and select Notifications."
            : "Your other alerts do not change."}
        </Card.Description>
      </Card.Header>
      {isStopped ? null : (
        <Card.Content className="gap-4">
          {result === "failed" ? (
            <p role="alert" className="text-danger text-sm">
              We could not stop the emails. Push the button again.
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
