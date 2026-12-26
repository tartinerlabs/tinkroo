export const DAY_MS = 24 * 60 * 60 * 1000;
/** Chats are deleted this long after handover + collection, or after release/cancel. */
export const CHAT_KEEP_MS = 7 * DAY_MS;

/** The customer pays within a day of acceptance to keep the maker's date. */
export const PAY_WITHIN_MS = DAY_MS;
/** How long before that the customer is reminded. */
export const PAY_REMINDER_MS = 3 * 60 * 60 * 1000;

export const iso = (d: Date | null | undefined) => d?.toISOString();

export const dayLabel = (at = new Date()) =>
  new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Singapore",
  }).format(at);

export const timeLabel = (at = new Date()) =>
  new Intl.DateTimeFormat("en-SG", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Singapore",
  }).format(at);

export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;
