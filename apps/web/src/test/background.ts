/** Stands in for Next.js after() and the Workflow SDK. */

import { HookConflictError } from "workflow/errors";

const ATTEMPTS = 5;

type Work = { run: () => unknown; attempts: number; token?: string };
let waiting: Work[] = [];
/** Held until its workflow ends: a second one with it is refused. */
const tokens = new Set<string>();

export function after(task: (() => unknown) | Promise<unknown>) {
  waiting.push({
    run: typeof task === "function" ? task : () => task,
    attempts: 1,
  });
}

export async function start<Args extends unknown[]>(
  workflow: (...args: Args) => Promise<unknown>,
  args: Args,
  { hook }: { hook?: { token: string } } = {},
) {
  const token = hook?.token;
  if (token) {
    if (tokens.has(token)) throw new HookConflictError(token);
    tokens.add(token);
  }
  waiting.push({ run: () => workflow(...args), attempts: ATTEMPTS, token });
  return { runId: "test" };
}

export class FatalError extends Error {}
export class RetryableError extends Error {}

/** No waiting: our timers check the clock again after they sleep. */
export const sleep = async () => {};

export const getStepMetadata = () => ({ stepId: "test", attempt: 1 });

/**
 * Runs what was left for after the response, and the workflows it started. A
 * workflow that fails runs again from the start, as its steps would.
 */
export async function finishBackgroundWork() {
  while (waiting.length > 0) {
    const [{ run, attempts, token }] = waiting.splice(0, 1);
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await run();
        break;
      } catch (error) {
        if (error instanceof FatalError) break;
      }
    }
    if (token) tokens.delete(token);
  }
}

export function forgetBackgroundWork() {
  waiting = [];
  tokens.clear();
}
