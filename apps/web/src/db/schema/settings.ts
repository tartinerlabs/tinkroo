import {
  boolean,
  index,
  integer,
  jsonb,
  primaryKey,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { AlertPreferences } from "../../lib/data/settings/types";
import { MATERIAL_IDS } from "../../lib/data/types";
import { sessions, users } from "./auth";

/**
 * What a person chose in Settings. No row, or a null column, means they never
 * changed it: `lib/data/settings` fills in the defaults.
 */
export const userSettings = snakeCase.table("user_settings", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Only the choices that differ from the defaults. */
  alerts: jsonb().$type<AlertPreferences>().notNull().default({}),
  /** Alerts arrive without sound between these hours, Singapore time. */
  quietHours: boolean().notNull().default(false),
  /** Hour of the day, 0 to 23. */
  quietFrom: integer().notNull().default(22),
  quietUntil: integer().notNull().default(8),
  /** Off stops product analytics for this account. */
  shareUsage: boolean().notNull().default(true),
  /** Makers further away than this are hidden. Unset for no limit. */
  travelKm: integer(),
  usualMaterial: text({ enum: MATERIAL_IDS }),
  usualColourId: text(),
  /** Send an expired request to the next nearest Makers, once. */
  askOtherMakers: boolean().notNull().default(false),
  /** Printed on receipts when set. */
  companyName: text(),
  companyUen: text(),
  /** The Stripe customer that saved cards belong to. Set only by the server. */
  stripeCustomerId: text().unique(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** A browser that gets alerts for this account. */
export const webPushSubscriptions = snakeCase.table(
  "web_push_subscriptions",
  {
    /** The browser's push address, unique to it. */
    endpoint: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Logging this browser out, from here or another device, stops its alerts. */
    sessionId: text()
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    p256dh: text().notNull(),
    auth: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)],
);

/** Neither person sees or can deal with the other while a row exists. */
export const blockedUsers = snakeCase.table(
  "blocked_users",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedUserId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.blockedUserId] }),
    index().on(table.blockedUserId),
  ],
);
