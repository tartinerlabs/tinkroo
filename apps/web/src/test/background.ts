/** Stands in for Next.js after() and the Workflow SDK. */

const ATTEMPTS = 5;

type Work = { run: () => unknown; attempts: number };
let waiting: Work[] = [];

export function after(task: (() => unknown) | Promise<unknown>) {
  waiting.push({
    run: typeof task === "function" ? task : () => task,
    attempts: 1,
  });
}

export async function start<Args extends unknown[]>(
  workflow: (...args: Args) => Promise<unknown>,
  args: Args,
) {
  waiting.push({ run: () => workflow(...args), attempts: ATTEMPTS });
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
    const [{ run, attempts }] = waiting.splice(0, 1);
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await run();
        break;
      } catch (error) {
        if (error instanceof FatalError) break;
      }
    }
  }
}

export function forgetBackgroundWork() {
  waiting = [];
}
