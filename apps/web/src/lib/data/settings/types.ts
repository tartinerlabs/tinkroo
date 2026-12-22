/** Things Tinkroo tells people about, and which side of an order they're on. */
export const ORDER_ALERTS = [
  "accepted",
  "requestEnded",
  "ready",
  "makerMessage",
] as const;
export const JOB_ALERTS = [
  "newRequest",
  "customerPaid",
  "customerCancelled",
  "customerMessage",
] as const;

export type AlertKind =
  | (typeof ORDER_ALERTS)[number]
  | (typeof JOB_ALERTS)[number];

/** Where an alert arrives: the phone app, or browsers it's turned on in. */
export type AlertChannel = "phone" | "web";

/** Choices that differ from the default, which is on everywhere. */
export type AlertPreferences = Partial<
  Record<AlertKind, Partial<Record<AlertChannel, boolean>>>
>;

/** Somewhere the account is logged in. */
export type LoggedInDevice = {
  id: string;
  /** "Chrome on Mac" */
  name: string;
  kind: "computer" | "phone";
  /** Saved at most once a day, so only the day means anything. */
  lastActiveAt: string;
  isCurrent: boolean;
};
