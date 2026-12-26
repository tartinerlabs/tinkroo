import { db } from "@web/db";
import { orderPayments, orders } from "@web/db/schema/orders";
import { eq } from "drizzle-orm";
import { Client } from "pg";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cancelOrder } from "./customer-orders";
import { startPrinting } from "./jobs";
import { addOrder, addPeople, CUSTOMER, MAKER, removeAll } from "./test-order";

const signedIn = vi.hoisted(() => ({ id: "" }));

vi.mock("@web/lib/payments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@web/lib/payments")>()),
  cancelOpenPayments: vi.fn(),
  settleRefunds: vi.fn(),
}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("../session", () => ({ signedInUser: async () => signedIn }));

beforeEach(addPeople);
afterEach(removeAll);

const accepted = {
  status: "accepted",
  makerUserId: MAKER,
  acceptedAt: new Date(),
  quoteTotalCents: 1000,
} as const;

const PRINTING =
  "The Maker started to print this order, so you can't cancel it now.";

async function saved(id: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  const [payment] = await db
    .select()
    .from(orderPayments)
    .where(eq(orderPayments.orderId, id));
  return { status: order.status, refund: payment?.refundStatus ?? null };
}

/**
 * Runs `act` while someone else holds the order, moves the order to `status`
 * once `act` is waiting for it, then lets it go on.
 */
async function raced<T>(id: string, status: string, act: () => Promise<T>) {
  const other = new Client({ connectionString: process.env.DATABASE_URL });
  await other.connect();
  await other.query("begin");
  await other.query("select 1 from orders where id = $1 for update", [id]);
  const result = act();
  await vi.waitFor(async () => {
    const { rows } = await other.query(
      "select 1 from pg_locks where not granted",
    );
    expect(rows).toHaveLength(1);
  });
  await other.query("update orders set status = $2 where id = $1", [
    id,
    status,
  ]);
  await other.query("commit");
  await other.end();
  return result;
}

test("a paid order is cancelled and refunded before printing", async () => {
  const id = await addOrder(accepted);
  signedIn.id = CUSTOMER;
  expect(await cancelOrder(id)).toMatchObject({ ok: true });
  expect(await saved(id)).toEqual({ status: "cancelled", refund: "due" });
});

test("a printing order can't be cancelled or refunded", async () => {
  const id = await addOrder({ ...accepted, status: "printing" });
  signedIn.id = CUSTOMER;
  expect(await cancelOrder(id)).toMatchObject({ ok: false, error: PRINTING });
  expect(await saved(id)).toEqual({ status: "printing", refund: null });
});

test("printing that starts while the customer cancels wins", async () => {
  const id = await addOrder(accepted);
  signedIn.id = CUSTOMER;
  const result = await raced(id, "printing", () => cancelOrder(id));
  expect(result).toMatchObject({ ok: false, error: PRINTING });
  expect(await saved(id)).toEqual({ status: "printing", refund: null });
});

test("printing can't start once the customer has cancelled", async () => {
  const id = await addOrder(accepted);
  signedIn.id = MAKER;
  const result = await raced(id, "cancelled", () => startPrinting(id));
  expect(result).toMatchObject({ ok: false, code: "invalid_state" });
  expect((await saved(id)).status).toBe("cancelled");
});
