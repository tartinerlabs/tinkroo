import { db } from "@web/db";
import { orders } from "@web/db/schema/orders";
import { expect, test } from "vitest";

test("database tests get an empty local database with every migration", async () => {
  expect(new URL(process.env.DATABASE_URL ?? "").hostname).toBe("127.0.0.1");
  expect(await db.select().from(orders)).toEqual([]);
});
