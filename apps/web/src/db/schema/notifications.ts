import {
  boolean,
  index,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { sessions, users } from "./auth";

/**
 * A phone that gets push notifications for this account. The token is the
 * phone's: logging in as someone else on it moves it to them.
 */
export const pushTokens = snakeCase.table(
  "push_tokens",
  {
    /** An Expo push token, "ExponentPushToken[…]". */
    token: text().primaryKey(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * Logging this phone out, from here or another device, stops its alerts.
     * Unset for phones registered before this was kept, until they next open.
     */
    sessionId: text().references(() => sessions.id, { onDelete: "cascade" }),
    /**
     * The app on this phone has the silent "quiet" Android channel. A push
     * naming a channel the phone lacks is never shown, so older apps are sent
     * the usual one.
     */
    hasQuietChannel: boolean().notNull().default(false),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index().on(table.userId)],
);
