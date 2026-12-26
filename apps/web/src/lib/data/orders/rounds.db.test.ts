import { db } from "@web/db";
import { orders } from "@web/db/schema/orders";
import { expireRequest } from "@web/workflows/expire-request";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { expireLater } from "./rounds";
import { addOrder, addPeople, removeAll } from "./test-order";

const start = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("next/server", () => ({ after: (run: () => unknown) => run() }));
vi.mock("../session", () => ({ signedInUser: vi.fn() }));
vi.mock("workflow", () => ({ sleep: async () => {} }));
vi.mock("workflow/api", () => ({ start }));

beforeEach(addPeople);
afterEach(removeAll);

const statusOf = async (id: string) =>
  (await db.select().from(orders).where(eq(orders.id, id)))[0].status;

const past = { expiresAt: new Date(Date.now() - 1000) };

test("a request's timer expires that request and no other", async () => {
  const [mine, other] = [await addOrder(past), await addOrder(past)];
  await expireRequest(past.expiresAt, mine);
  expect(await statusOf(mine)).toBe("expired");
  expect(await statusOf(other)).toBe("requested");
});

test("a timer without an order id expires everything due", async () => {
  const [one, two] = [await addOrder(past), await addOrder(past)];
  const waiting = await addOrder();
  await expireRequest(past.expiresAt);
  expect(await statusOf(one)).toBe("expired");
  expect(await statusOf(two)).toBe("expired");
  expect(await statusOf(waiting)).toBe("requested");
});

test("a timer leaves a request with a later expiry alone", async () => {
  const id = await addOrder();
  await expireRequest(past.expiresAt, id);
  expect(await statusOf(id)).toBe("requested");
});

test("each request's timer is started with its order id", () => {
  expireLater("TK-1", past.expiresAt);
  expect(start).toHaveBeenCalledWith(expireRequest, [past.expiresAt, "TK-1"]);
});
