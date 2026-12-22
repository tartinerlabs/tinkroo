import type { ActionErrorCode, ActionResult } from "./types";

export const ok = { ok: true, data: undefined } as const;

export const fail = (
  code: ActionErrorCode,
  error: string,
): ActionResult<never> => ({
  ok: false,
  code,
  error,
});
