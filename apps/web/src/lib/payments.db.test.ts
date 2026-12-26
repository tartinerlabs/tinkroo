import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import { orderPayments, orders } from "@web/db/schema/orders";
import { asc, eq } from "drizzle-orm";
import type Stripe from "stripe";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { issueRefunds, syncPayment, syncRefunds } from "./payments";

const CUSTOMER = "customer-1";
const MAKER = "maker-1";
const ORDER = "TK-2001";
const INTENT = "pi_1";
/** S$ 100 print and the S$ 0.50 fee. */
const AMOUNT = 10_050;

type Create = (
  params: Stripe.RefundCreateParams,
  options: Stripe.RequestOptions,
) => Promise<Stripe.Refund>;

/**
 * Stripe's refunds, as its API describes them: a key gives its first answer
 * again, and no more than the payment can go back.
 */
const stripe = vi.hoisted(() => {
  const refunds: Stripe.Refund[] = [];
  const answers = new Map<string, Stripe.Refund>();
  const isLive = (r: Stripe.Refund) =>
    r.status !== "failed" && r.status !== "canceled";
  const add = (intent: string, amount: number, status = "succeeded") => {
    const refund = {
      id: `re_${refunds.length + 1}`,
      payment_intent: intent,
      amount,
      status,
      created: Date.UTC(2026, 11, 20) / 1000 + refunds.length,
    } as Stripe.Refund;
    refunds.unshift(refund);
    return refund;
  };
  const create: Create = async (params, options) => {
    const key = options.idempotencyKey as string;
    const intent = params.payment_intent as string;
    const before = answers.get(key);
    if (before) return before;
    const returned = refunds
      .filter((r) => r.payment_intent === intent && isLive(r))
      .reduce((total, r) => total + r.amount, 0);
    if (returned >= 10_050)
      throw Object.assign(new Error("Charge has already been refunded."), {
        code: "charge_already_refunded",
      });
    const refund = add(intent, 10_050 - returned);
    // The answer is kept as it was, whatever happens to the refund later
    answers.set(key, { ...refund });
    return refund;
  };
  return {
    refunds,
    answers,
    add,
    realCreate: create,
    create: vi.fn(create),
    list: vi.fn(async ({ payment_intent }: Stripe.RefundListParams) => ({
      data: refunds
        .filter((r) => r.payment_intent === payment_intent)
        .map((r) => ({ ...r })),
    })),
    retrieveIntent: vi.fn(),
  };
});

vi.mock("@web/lib/stripe", () => ({
  getStripe: () => ({
    refunds: { create: stripe.create, list: stripe.list },
    paymentIntents: { retrieve: stripe.retrieveIntent },
  }),
}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));

const payments = () =>
  db.select().from(orderPayments).orderBy(asc(orderPayments.createdAt));
const payment = async () => (await payments())[0];

const pay = (set: Partial<typeof orderPayments.$inferInsert> = {}) =>
  db.insert(orderPayments).values({
    orderId: ORDER,
    makerUserId: MAKER,
    stripeAccountId: "acct_1",
    stripePaymentIntentId: INTENT,
    amountCents: AMOUNT,
    serviceFeeCents: 50,
    commissionCents: 500,
    quoteCents: 10_000,
    status: "succeeded",
    paidAt: new Date("2026-12-19T04:00:00Z"),
    ...set,
  });

const clear = async () => {
  await db.delete(orders);
  await db.delete(makerProfiles);
  await db.delete(users);
};
afterAll(clear);

beforeEach(async () => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  stripe.refunds.length = 0;
  stripe.answers.clear();
  stripe.create.mockImplementation(stripe.realCreate);
  await clear();
  await db.insert(users).values([
    { id: CUSTOMER, name: "Mei Tan", email: "mei@example.com" },
    { id: MAKER, name: "Ravi Kumar", email: "ravi@example.com" },
  ]);
  await db.insert(makerProfiles).values({ userId: MAKER });
  await db.insert(orders).values({
    id: ORDER,
    customerUserId: CUSTOMER,
    title: "Hex wall shelf",
    pickupArea: "Bedok",
    status: "cancelled",
  });
});

test("a due refund returns the whole payment once", async () => {
  await pay({ refundStatus: "due" });
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.refunds).toHaveLength(1);
  expect(await payment()).toMatchObject({
    refundStatus: "succeeded",
    refundedCents: AMOUNT,
    stripeRefundId: "re_1",
  });
});

test("the key and what is sent to Stripe stay as they were", async () => {
  await pay({ refundStatus: "due" });
  const { id } = await payment();
  await issueRefunds(ORDER);
  expect(stripe.create.mock.calls[0]).toMatchObject([
    {
      payment_intent: INTENT,
      reverse_transfer: true,
      refund_application_fee: true,
      metadata: { orderId: ORDER, paymentId: id },
    },
    { idempotencyKey: `order-refund:${id}:first` },
  ]);
});

test("a refund that can't be made stays due, and is made by a later try", async () => {
  await pay({ refundStatus: "due" });
  stripe.create.mockRejectedValueOnce(new Error("Stripe is down"));
  expect(await issueRefunds(ORDER)).toBe(1);
  expect((await payment()).refundStatus).toBe("due");
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.refunds).toHaveLength(1);
});

const loseReply = () =>
  stripe.create.mockImplementationOnce(async (params, options) => {
    await stripe.realCreate(params, options);
    throw new Error("Timed out");
  });

test("a refund whose reply was lost isn't made again", async () => {
  await pay({ refundStatus: "due" });
  loseReply();
  expect(await issueRefunds(ORDER)).toBe(1);
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.refunds).toHaveLength(1);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("nor when Stripe has forgotten the key by then", async () => {
  await pay({ refundStatus: "due" });
  loseReply();
  await issueRefunds(ORDER);
  stripe.answers.clear();
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.refunds).toHaveLength(1);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("two tries and a webhook at once make one refund", async () => {
  await pay({ refundStatus: "due" });
  await Promise.all([
    issueRefunds(ORDER),
    issueRefunds(ORDER),
    syncRefunds(INTENT),
  ]);
  expect(stripe.refunds).toHaveLength(1);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("a failed refund gets one new refund, with a new key", async () => {
  await pay({ refundStatus: "due" });
  await issueRefunds(ORDER);
  stripe.refunds[0].status = "failed";
  expect(await syncRefunds(INTENT)).toMatchObject({ isDue: true });
  expect(await payment()).toMatchObject({
    refundStatus: "failed",
    refundedCents: 0,
    refundedAt: null,
  });
  await Promise.all([issueRefunds(ORDER), issueRefunds(ORDER)]);
  expect(stripe.refunds.map((r) => r.status)).toEqual(["succeeded", "failed"]);
  const { id } = await payment();
  expect(stripe.create.mock.lastCall?.[1].idempotencyKey).toBe(
    `order-refund:${id}:re_1`,
  );
  // A late report about the first one doesn't undo the second
  await syncRefunds(INTENT);
  expect(await payment()).toMatchObject({
    refundStatus: "succeeded",
    stripeRefundId: "re_2",
  });
});

test("a refund we never heard of isn't made again after a failed one", async () => {
  stripe.add(INTENT, AMOUNT, "failed");
  stripe.add(INTENT, AMOUNT, "pending");
  await pay({ refundStatus: "failed", stripeRefundId: "re_1" });
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.create).not.toHaveBeenCalled();
  expect(await payment()).toMatchObject({
    refundStatus: "pending",
    stripeRefundId: "re_2",
  });
});

test("after three failed refunds no more are made, and it stays due", async () => {
  for (let i = 0; i < 3; i++) stripe.add(INTENT, AMOUNT, "failed");
  await pay({ refundStatus: "failed", stripeRefundId: "re_3" });
  expect(await issueRefunds(ORDER)).toBe(1);
  expect(stripe.create).not.toHaveBeenCalled();
});

test("an older pending report doesn't undo a refund's end", async () => {
  await pay({ refundStatus: "due" });
  await issueRefunds(ORDER);
  for (const [status, saved] of [
    ["succeeded", "succeeded"],
    ["failed", "failed"],
  ]) {
    stripe.refunds[0].status = status;
    await syncRefunds(INTENT);
    stripe.refunds[0].status = "pending";
    await syncRefunds(INTENT);
    expect((await payment()).refundStatus).toBe(saved);
  }
});

test("a part refund keeps the order paid and saves the amount", async () => {
  await pay();
  stripe.add(INTENT, 5025);
  expect(await syncRefunds(INTENT)).toMatchObject({ isDue: false });
  expect(await payment()).toMatchObject({
    refundStatus: null,
    refundedCents: 5025,
    refundedAt: new Date("2026-12-20T00:00:00Z"),
  });
});

test("a part refund that fails is never made in full", async () => {
  await pay();
  stripe.add(INTENT, 5025, "failed");
  expect(await syncRefunds(INTENT)).toMatchObject({ isDue: false });
  expect(await payment()).toMatchObject({
    refundStatus: null,
    refundedCents: 0,
  });
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.create).not.toHaveBeenCalled();
});

test("cancelling after a part refund returns the rest", async () => {
  await pay({ refundStatus: "due", refundedCents: 5025 });
  stripe.add(INTENT, 5025);
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.refunds.map((r) => r.amount)).toEqual([5025, 5025]);
  expect(await payment()).toMatchObject({
    refundStatus: "succeeded",
    refundedCents: AMOUNT,
  });
});

test("part refunds that add up to everything count as refunded", async () => {
  await pay();
  stripe.add(INTENT, 5025);
  stripe.add(INTENT, 5025);
  await syncRefunds(INTENT);
  expect(await payment()).toMatchObject({
    refundStatus: "succeeded",
    refundedCents: AMOUNT,
  });
});

test("refunds of payments we don't know are left alone", async () => {
  expect(await syncRefunds("pi_other")).toBeNull();
});

test("paid in two tabs: one payment is kept and one is refunded", async () => {
  await db
    .update(orders)
    .set({ status: "accepted", makerUserId: MAKER })
    .where(eq(orders.id, ORDER));
  await pay({ status: "requires_payment", paidAt: null });
  await pay({
    status: "requires_payment",
    paidAt: null,
    stripePaymentIntentId: "pi_2",
  });
  stripe.retrieveIntent.mockImplementation(async (id: string) => ({
    id,
    status: "succeeded",
    created: 1_797_000_000,
    application_fee_amount: 550,
    latest_charge: null,
  }));
  await Promise.all([syncPayment(INTENT), syncPayment("pi_2")]);
  const statuses = (await payments()).map((p) => p.refundStatus);
  expect(statuses.sort()).toEqual([null, "succeeded"].sort());
  expect(stripe.refunds).toHaveLength(1);
});
