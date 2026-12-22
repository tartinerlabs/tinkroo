import { BREAK_DAYS, type BreakLength } from "./choices";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Singapore is always 8 hours ahead of UTC. */
const SG_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The start of the day, in Singapore, that requests come in again. */
export function breakUntil(length: BreakLength, now: Date) {
  const today = Math.floor((now.getTime() + SG_OFFSET_MS) / DAY_MS);
  return new Date((today + BREAK_DAYS[length]) * DAY_MS - SG_OFFSET_MS);
}
