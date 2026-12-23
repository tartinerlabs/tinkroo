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

/**
 * The alerts that also go out by email, and what to call them when someone
 * stops them. Chat messages don't: they'd fill an inbox.
 */
export const EMAIL_ALERTS = {
  accepted: "Makers accepting your requests",
  requestEnded: "requests that end",
  ready: "prints ready for pickup",
  newRequest: "new print requests",
  customerPaid: "customers paying",
  customerCancelled: "customers cancelling",
} as const satisfies Partial<Record<AlertKind, string>>;

export type EmailAlertKind = keyof typeof EMAIL_ALERTS;

export const isEmailAlert = (kind: AlertKind): kind is EmailAlertKind =>
  Object.hasOwn(EMAIL_ALERTS, kind);

/** Where an alert arrives: the phone app, browsers it's turned on in, or email. */
export const ALERT_CHANNELS = ["phone", "web", "email"] as const;

export type AlertChannel = (typeof ALERT_CHANNELS)[number];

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
