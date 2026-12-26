import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import { orderPayments, orders } from "@web/db/schema/orders";
import { asc } from "drizzle-orm";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { cancelOpenPayments } from "./payments";

const CUSTOMER = "customer-1";
const MAKER = "maker-1";
const NEXT_MAKER = "maker-2";
const ORDER = "TK-2001";
const OTHER_ORDER = "TK-2002";

const stripe = vi.hoisted(() => ({
  getStripe: vi.fn(),
  cancel: vi.fn(),
  retrieve: vi.fn(),
}));
vi.mock("@web/lib/stripe", () => ({ getStripe: stripe.getStripe }));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));

const pay = (
  intent: string | null,
  set: Partial<typeof orderPayments.$inferInsert> = {},
) =>
  db.insert(orderPayments).values({
    orderId: ORDER,
    makerUserId: MAKER,
    stripeAccountId: "acct_1",
    stripePaymentIntentId: intent,
    amountCents: 10_050,
    serviceFeeCents: 50,
    commissionCents: 500,
    quoteCents: 10_000,
    status: "requires_payment",
    ...set,
  });

/** Each payment's status, by its PaymentIntent. */
const statuses = async () =>
  Object.fromEntries(
    (
      await db
        .select()
        .from(orderPayments)
        .orderBy(asc(orderPayments.createdAt))
    ).map((row) => [row.stripePaymentIntentId, row.status]),
  );

const cancelled = () => stripe.cancel.mock.calls.map(([intent]) => intent);

const clear = async () => {
  await db.delete(orders);
  await db.delete(makerProfiles);
  await db.delete(users);
};
afterAll(clear);

beforeEach(async () => {
  vi.restoreAllMocks();
  stripe.cancel.mockReset().mockResolvedValue({});
  stripe.retrieve.mockReset().mockRejectedValue(new Error("Stripe is down"));
  stripe.getStripe.mockReset().mockReturnValue({
    paymentIntents: { cancel: stripe.cancel, retrieve: stripe.retrieve },
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await clear();
  await db.insert(users).values(
    [CUSTOMER, MAKER, NEXT_MAKER].map((id) => ({
      id,
      name: id,
      email: `${id}@example.com`,
    })),
  );
  await db
    .insert(makerProfiles)
    .values([{ userId: MAKER }, { userId: NEXT_MAKER }]);
  await db.insert(orders).values(
    [ORDER, OTHER_ORDER].map((id) => ({
      id,
      customerUserId: CUSTOMER,
      title: "Hex wall shelf",
      pickupArea: "Bedok",
      status: "cancelled" as const,
    })),
  );
});

test("only this order's unpaid payments are stopped", async () => {
  await pay("pi_open");
  await pay("pi_failed", { status: "failed" });
  await pay("pi_processing", { status: "processing" });
  await pay("pi_paid", { status: "succeeded" });
  await pay("pi_other", { orderId: OTHER_ORDER });
  await pay(null);
  expect(await cancelOpenPayments(ORDER)).toBeUndefined();
  expect(cancelled().sort()).toEqual(["pi_failed", "pi_open"]);
  expect(stripe.cancel).toHaveBeenCalledWith("pi_open", {
    cancellation_reason: "abandoned",
  });
  expect(await statuses()).toEqual({
    pi_open: "canceled",
    pi_failed: "canceled",
    pi_processing: "processing",
    pi_paid: "succeeded",
    pi_other: "requires_payment",
    null: "requires_payment",
  });
  expect(console.warn).not.toHaveBeenCalled();
});

test("with a Maker, the next Maker's payment is left alone", async () => {
  await pay("pi_1");
  await pay("pi_2", { makerUserId: NEXT_MAKER });
  await cancelOpenPayments(ORDER, MAKER);
  expect(await statuses()).toEqual({
    pi_1: "canceled",
    pi_2: "requires_payment",
  });
});

test("one that Stripe won't cancel is synced, and the rest still stop", async () => {
  await pay("pi_1");
  await pay("pi_2");
  const refused = new Error("already processing");
  stripe.cancel.mockImplementation(async (intent) => {
    if (intent === "pi_1") throw refused;
    return {};
  });
  stripe.retrieve.mockImplementation(async (id) => ({
    id,
    status: "processing",
    amount: 10_050,
    metadata: {},
  }));
  await cancelOpenPayments(ORDER);
  expect(stripe.retrieve.mock.calls.map(([intent]) => intent)).toEqual([
    "pi_1",
  ]);
  expect(await statuses()).toEqual({ pi_1: "processing", pi_2: "canceled" });
  // Stripe's own error is logged, not one wrapped around it
  expect(vi.mocked(console.warn).mock.calls).toEqual([
    ["[stripe] couldn't cancel pi_1", refused],
  ]);
});

test("a sync that fails too doesn't stop the others", async () => {
  await pay("pi_1");
  await pay("pi_2");
  stripe.cancel.mockRejectedValue(new Error("Stripe is down"));
  expect(await cancelOpenPayments(ORDER)).toBeUndefined();
  expect(stripe.retrieve).toHaveBeenCalledTimes(2);
  expect(await statuses()).toEqual({
    pi_1: "requires_payment",
    pi_2: "requires_payment",
  });
});

test("a cancel that isn't saved is synced from Stripe", async () => {
  await pay("pi_1");
  const lost = new Error("connection lost");
  vi.spyOn(db, "update").mockImplementationOnce(() => {
    throw lost;
  });
  stripe.retrieve.mockResolvedValue({
    id: "pi_1",
    status: "canceled",
    amount: 10_050,
    metadata: {},
  });
  await cancelOpenPayments(ORDER);
  expect(vi.mocked(console.warn).mock.calls).toEqual([
    ["[stripe] couldn't cancel pi_1", lost],
  ]);
  expect(await statuses()).toEqual({ pi_1: "canceled" });
});

test("they are stopped one at a time", async () => {
  await pay("pi_1");
  await pay("pi_2");
  await pay("pi_3");
  let running = 0;
  let most = 0;
  stripe.cancel.mockImplementation(async () => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    return {};
  });
  await cancelOpenPayments(ORDER);
  expect(stripe.cancel).toHaveBeenCalledTimes(3);
  expect(most).toBe(1);
});

// releaseUnpaid relies on this: it must not move the order when this fails
test("a failure before the first cancel reaches the caller as it is", async () => {
  await pay("pi_1");
  const noKey = new Error("no Stripe key");
  stripe.getStripe.mockImplementation(() => {
    throw noKey;
  });
  await expect(cancelOpenPayments(ORDER)).rejects.toBe(noKey);
  const down = new Error("database is down");
  vi.spyOn(db, "select").mockImplementationOnce(() => {
    throw down;
  });
  await expect(cancelOpenPayments(ORDER)).rejects.toBe(down);
  expect(stripe.cancel).not.toHaveBeenCalled();
});
