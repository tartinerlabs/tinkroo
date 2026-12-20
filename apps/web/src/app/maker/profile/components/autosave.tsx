"use client";

import { Alert } from "@heroui/react";
import type { ActionResult } from "@web/lib/data/types";
import { useState, useTransition } from "react";

const FALLBACK_ERROR = "Couldn't save. Check your connection and try again.";

/**
 * Runs a server action in a transition and tracks the quiet "Saved" status that
 * replaces a Save button. `onFail` lets the caller roll back an optimistic change.
 */
export function useAutosave() {
  const [isPending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function save(run: () => Promise<ActionResult>, onFail?: () => void) {
    setSaved(false);
    setError(null);
    startTransition(async () => {
      let result: ActionResult;
      try {
        result = await run();
      } catch {
        result = { ok: false, error: FALLBACK_ERROR, code: "invalid_input" };
      }
      if (result.ok) {
        setSaved(true);
      } else {
        onFail?.();
        setError(result.error);
      }
    });
  }

  return { isPending, saved, error, save };
}

/** Always rendered so screen readers announce each change. */
export function SaveStatus({
  isPending,
  saved,
}: {
  isPending: boolean;
  saved: boolean;
}) {
  return (
    <output className="block min-h-5 text-sm text-muted">
      {isPending ? "Saving…" : saved ? "Saved" : ""}
    </output>
  );
}

export function SaveError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Not saved</Alert.Title>
        <Alert.Description>{error}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
