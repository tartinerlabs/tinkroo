import { index, snakeCase, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./auth";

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
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index().on(table.userId)],
);
