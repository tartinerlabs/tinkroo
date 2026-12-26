import { POST } from "@web/app/api/stripe/webhook/route";
import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { makerProfiles } from "@web/db/schema/makers";
import { orderLines, orderPayments, orders } from "@web/db/schema/orders";
import { stripeEvents } from "@web/db/schema/stripe";
import { refundOrder } from "@web/workflows/refund-order";
import { sendEmail } from "@web/workflows/send-email";
import { asc, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { RetryableError } from "workflow";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import { cancelOrder, getMyOrder } from "./data/orders/customer-orders";
import {
  issueRefunds,
  settleRefunds,
  syncPayment,
  syncRefunds,
} from "./payments";
import { send } from "./resend";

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
  const add = (
    intent: string,
    amount: number,
    status = "succeeded",
    metadata: Stripe.MetadataParam = {},
  ) => {
    const refund = {
      id: `re_${refunds.length + 1}`,
      payment_intent: intent,
      amount,
      status,
      metadata,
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
    const refund = add(
      intent,
      10_050 - returned,
      "succeeded",
      params.metadata as Stripe.MetadataParam,
    );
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
    // Every page, as Stripe's list gives them when it is looped over
    list: vi.fn(async function* ({ payment_intent }: Stripe.RefundListParams) {
      for (const r of refunds.filter(
        (r) => r.payment_intent === payment_intent,
      ))
        yield { ...r };
    }),
    retrieveIntent: vi.fn(),
  };
});

vi.mock("@web/lib/stripe", () => ({
  getStripe: () => ({
    refunds: { create: stripe.create, list: stripe.list },
    paymentIntents: { retrieve: stripe.retrieveIntent },
    webhooks: { constructEventAsync: async (body: string) => JSON.parse(body) },
  }),
}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("@web/lib/data/session", () => ({
  signedInUser: async () => ({ id: CUSTOMER }),
}));
vi.mock("next/cache", () => ({ io: async () => {} }));

/** Work left for after the response, for a test to wait for. */
const later: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (work: () => Promise<unknown>) => later.push(work()),
}));
const afterwards = () => Promise.all(later.splice(0));

// One run per token, like the real one
const tokens = new Set<string>();
vi.mock("workflow/api", () => ({
  start: vi.fn(async (_workflow, _args, options) => {
    const token = options?.hook?.token;
    if (!token) return;
    if (tokens.has(token)) throw new HookConflictError(token);
    tokens.add(token);
  }),
}));
vi.mock("workflow", async (original) => ({
  ...(await original<typeof import("workflow")>()),
  sleep: async () => {},
  // Opens the hook its run was started with. Disposing it frees the token
  createHook: ({ token }: { token: string }) => ({
    dispose: () => tokens.delete(token),
  }),
  getStepMetadata: () => ({ stepId: "step-1", attempt: 1 }),
}));
vi.mock("@web/lib/resend", async (original) => ({
  ...(await original<typeof import("@web/lib/resend")>()),
  send: vi.fn(async () => null),
}));

/** Every workflow started, with what it was given. */
const runs = () =>
  vi.mocked(start).mock.calls as unknown as [unknown, unknown[]][];

/** The orders whose refund workflow was started. */
const refundRuns = () =>
  runs()
    .filter(([workflow]) => workflow === refundOrder)
    .map(([, [orderId]]) => orderId);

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
  await db.delete(stripeEvents);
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
  tokens.clear();
  later.length = 0;
  vi.stubEnv("RESEND_API_KEY", "");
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
  await db.insert(orderLines).values({
    orderId: ORDER,
    position: 0,
    name: "Hex wall shelf",
    material: "pla",
    colourId: "black",
    quantity: 1,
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

test("a read that ends late doesn't undo what a newer one saved", async () => {
  await pay();
  stripe.add(INTENT, 5025);
  const half = { ...stripe.refunds[0] };
  const { promise: released, resolve: release } = Promise.withResolvers<void>();
  // Stripe answers this read with one half, but slowly
  stripe.list.mockImplementationOnce(async function* () {
    await released;
    yield half;
  });
  const late = syncRefunds(INTENT);
  await vi.waitFor(() => expect(stripe.list).toHaveBeenCalledTimes(1));
  // Meanwhile the other half goes back too, and that is saved
  stripe.add(INTENT, 5025);
  await syncRefunds(INTENT);
  release();
  expect(await late).toMatchObject({ isDue: false });
  expect(await payment()).toMatchObject({
    refundStatus: "succeeded",
    refundedCents: AMOUNT,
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

const acceptedOrder = () =>
  db
    .update(orders)
    .set({
      status: "accepted",
      makerUserId: MAKER,
      acceptedAt: new Date(),
      quoteTotalCents: 10_000,
    })
    .where(eq(orders.id, ORDER));

test("cancelling a paid order refunds at once, with a workflow behind it", async () => {
  await acceptedOrder();
  await pay();
  expect(await cancelOrder(ORDER)).toEqual({ ok: true, data: undefined });
  expect((await payment()).refundStatus).toBe("succeeded");
  await afterwards();
  expect(refundRuns()).toEqual([ORDER]);
  await refundOrder(ORDER);
  expect(stripe.refunds).toHaveLength(1);
});

test("after a part refund, cancelling returns the rest", async () => {
  await acceptedOrder();
  await pay();
  stripe.add(INTENT, 5025);
  await syncRefunds(INTENT);
  await cancelOrder(ORDER);
  expect(stripe.refunds.map((r) => r.amount)).toEqual([5025, 5025]);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("cancelling works when Stripe is down, and the workflow refunds", async () => {
  await acceptedOrder();
  await pay();
  stripe.create.mockRejectedValueOnce(new Error("Stripe is down"));
  expect((await cancelOrder(ORDER)).ok).toBe(true);
  expect((await payment()).refundStatus).toBe("due");
  await afterwards();
  expect(refundRuns()).toEqual([ORDER]);
  await refundOrder(ORDER);
  expect((await payment()).refundStatus).toBe("succeeded");
  expect(stripe.refunds).toHaveLength(1);
});

test("cancelling works, and refunds, when the workflow can't start", async () => {
  await acceptedOrder();
  await pay();
  vi.mocked(start).mockRejectedValueOnce(new Error("Workflow is down"));
  expect((await cancelOrder(ORDER)).ok).toBe(true);
  await afterwards();
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("cancelling doesn't wait for the workflow to start", async () => {
  await acceptedOrder();
  await pay();
  vi.mocked(start).mockReturnValueOnce(new Promise(() => {}));
  expect((await cancelOrder(ORDER)).ok).toBe(true);
});

test("cancelling an unpaid order starts no refund", async () => {
  await acceptedOrder();
  await cancelOrder(ORDER);
  await afterwards();
  expect(refundRuns()).toEqual([]);
});

test("the workflow, a webhook and a cancel at once make one refund", async () => {
  await pay({ refundStatus: "due" });
  await Promise.all([
    refundOrder(ORDER),
    settleRefunds(ORDER),
    settleRefunds(ORDER),
    syncRefunds(INTENT),
  ]);
  await afterwards();
  expect(stripe.refunds).toHaveLength(1);
  // The second start was refused, and that is fine
  expect(tokens.size).toBe(1);
});

test("opening an order resumes a refund nobody is making", async () => {
  await pay({ refundStatus: "due", updatedAt: new Date(Date.now() - 3.6e6) });
  await getMyOrder(ORDER);
  await afterwards();
  expect(refundRuns()).toEqual([ORDER]);
});

test("but not one marked just now, or one support has had for weeks", async () => {
  const ago = (ms: number) => new Date(Date.now() - ms);
  await pay({ refundStatus: "due", updatedAt: ago(60_000) });
  await getMyOrder(ORDER);
  await db
    .update(orderPayments)
    .set({ refundStatus: "due", updatedAt: ago(26 * 24 * 3.6e6) });
  await getMyOrder(ORDER);
  await afterwards();
  expect(refundRuns()).toEqual([]);
});

test("a late payment left unrefunded is settled by the next report of it", async () => {
  await pay({ refundStatus: "due" });
  stripe.retrieveIntent.mockResolvedValue({ id: INTENT, status: "succeeded" });
  await syncPayment(INTENT);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("an old report of a failed try doesn't undo a payment made since", async () => {
  await acceptedOrder();
  await pay({ status: "requires_payment", paidAt: null });
  stripe.retrieveIntent.mockResolvedValue({
    id: INTENT,
    status: "requires_payment_method",
    last_payment_error: { code: "card_declined" },
  });
  let late: Promise<boolean> | undefined;
  await db.transaction(async (tx) => {
    await tx.update(orderPayments).set({ status: "succeeded" });
    late = syncPayment(INTENT);
    // It has read the unpaid row once it waits for this one
    await vi.waitFor(async () => {
      const { rows } = await tx.execute<{ n: number }>(
        sql`select 1 as n from pg_locks where not granted`,
      );
      expect(rows).toHaveLength(1);
    });
  });
  await late;
  expect((await payment()).status).toBe("succeeded");
});

const refundEvent = (type: string) => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test");
  return POST(
    new Request("http://localhost/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "test" },
      body: JSON.stringify({
        id: `evt_${type}`,
        object: "event",
        type,
        data: { object: { id: "re_1", payment_intent: INTENT } },
      }),
    }),
  );
};

test("a refund that fails later is tried again by the workflow", async () => {
  await pay({ refundStatus: "due" });
  await issueRefunds(ORDER);
  expect((await refundEvent("refund.updated")).status).toBe(200);
  expect(refundRuns()).toEqual([]);
  stripe.refunds[0].status = "failed";
  expect((await refundEvent("refund.failed")).status).toBe(200);
  expect(refundRuns()).toEqual([ORDER]);
  await refundOrder(ORDER);
  expect(stripe.refunds.map((r) => r.status)).toEqual(["succeeded", "failed"]);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("Stripe sends refund.failed again when the workflow can't start", async () => {
  await pay({ refundStatus: "pending", stripeRefundId: "re_1" });
  stripe.add(INTENT, AMOUNT, "failed");
  vi.mocked(start).mockRejectedValueOnce(new Error("Workflow is down"));
  expect((await refundEvent("refund.failed")).status).toBe(500);
  expect((await refundEvent("refund.failed")).status).toBe(200);
  expect(refundRuns()).toEqual([ORDER, ORDER]);
});

test("refund.failed is fine while the order's workflow is running", async () => {
  await pay({ refundStatus: "pending", stripeRefundId: "re_1" });
  stripe.add(INTENT, AMOUNT, "failed");
  tokens.add(`refund-order:${ORDER}`);
  expect((await refundEvent("refund.failed")).status).toBe(200);
});

test("a failed part refund by hand starts nothing", async () => {
  await pay();
  stripe.add(INTENT, 5025, "failed");
  await refundEvent("refund.failed");
  expect(refundRuns()).toEqual([]);
});

const setOrder = (set: Partial<typeof orders.$inferInsert>) =>
  db.update(orders).set(set).where(eq(orders.id, ORDER));

test.each([
  "failed",
  "canceled",
])("a full refund by hand that ends %s leaves a printing order paid", async (ended) => {
  await setOrder({ status: "printing", makerUserId: MAKER });
  await pay();
  stripe.add(INTENT, AMOUNT, "pending");
  await refundEvent("refund.created");
  expect((await payment()).refundStatus).toBe("pending");
  stripe.refunds[0].status = ended;
  for (const type of ["refund.failed", "refund.updated"])
    expect((await refundEvent(type)).status).toBe(200);
  expect(refundRuns()).toEqual([]);
  expect(await issueRefunds(ORDER)).toBe(0);
  expect(stripe.create).not.toHaveBeenCalled();
  expect(await payment()).toMatchObject({
    refundStatus: null,
    stripeRefundId: null,
    refundedCents: 0,
  });
});

test("a part refund after a failed full one by hand is saved", async () => {
  await setOrder({ status: "printing", makerUserId: MAKER });
  await pay();
  stripe.add(INTENT, AMOUNT, "canceled");
  stripe.add(INTENT, 5025);
  expect(await syncRefunds(INTENT)).toMatchObject({ isDue: false });
  expect(await payment()).toMatchObject({
    refundStatus: null,
    refundedCents: 5025,
  });
});

test("a cancel after a failed refund by hand still refunds it", async () => {
  await acceptedOrder();
  await pay({ refundStatus: "pending", stripeRefundId: "re_1" });
  stripe.add(INTENT, AMOUNT, "canceled");
  await syncRefunds(INTENT);
  expect((await cancelOrder(ORDER)).ok).toBe(true);
  expect(stripe.refunds.map((r) => r.status)).toEqual([
    "succeeded",
    "canceled",
  ]);
  expect((await payment()).refundStatus).toBe("succeeded");
});

test("a refund by hand that fails on a cancelled order is made again", async () => {
  // A cancelled order keeps its Maker
  await setOrder({ makerUserId: MAKER });
  await pay({ refundStatus: "pending", stripeRefundId: "re_1" });
  stripe.add(INTENT, AMOUNT, "failed");
  await refundEvent("refund.failed");
  expect(refundRuns()).toEqual([ORDER]);
  await refundOrder(ORDER);
  expect(stripe.refunds.map((r) => r.status)).toEqual(["succeeded", "failed"]);
});

test("a refund by hand that fails on a second payment is made again", async () => {
  await acceptedOrder();
  await pay({ stripePaymentIntentId: "pi_2" });
  await pay({ refundStatus: "pending", stripeRefundId: "re_1" });
  stripe.add(INTENT, AMOUNT, "failed");
  await refundEvent("refund.failed");
  expect(refundRuns()).toEqual([ORDER]);
});

test("our own refund that fails is made again, whatever the order", async () => {
  await acceptedOrder();
  await pay({ refundStatus: "due" });
  await issueRefunds(ORDER);
  stripe.refunds[0].status = "failed";
  await refundEvent("refund.failed");
  expect(refundRuns()).toEqual([ORDER]);
  await refundOrder(ORDER);
  expect(stripe.refunds.map((r) => r.status)).toEqual(["succeeded", "failed"]);
});

test("out of retries, support gets one email about the payment", async () => {
  vi.stubEnv("RESEND_API_KEY", "re_test_unused");
  vi.stubEnv("BETTER_AUTH_URL", "https://tinkroo.test");
  await pay({ refundStatus: "due" });
  stripe.create.mockRejectedValue(new Error("Stripe is down"));
  // One try each here: the retries belong to the workflow engine
  await refundOrder(ORDER);
  await refundOrder(ORDER);
  const alert = { type: "refundStuck", orderId: ORDER, paymentId: INTENT };
  const once = {
    hook: { token: `refund-stuck:${INTENT}`, minRetention: "30d" },
  };
  expect(runs()).toEqual([
    [sendEmail, [alert], once],
    [sendEmail, [alert], once],
  ]);
  const results = await Promise.allSettled(
    vi.mocked(start).mock.results.map((r) => r.value),
  );
  expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);

  await sendEmail({ type: "refundStuck", orderId: ORDER, paymentId: INTENT });
  const [message] = vi.mocked(send).mock.calls[0];
  expect(message.to).toBe("contact@tinkroo.com");
  const { heading, lines, preview } = message.content.props as {
    heading: string;
    lines: string[];
    preview: string;
  };
  const text = [message.subject, heading, preview, ...lines].join(" ");
  expect(text).toContain(ORDER);
  expect(text).toContain(INTENT);
  for (const personal of ["Mei", "Ravi", "example.com", "Bedok"])
    expect(text).not.toContain(personal);
});

test("a stuck refund email that is never sent can be started again", async () => {
  vi.stubEnv("RESEND_API_KEY", "re_test_unused");
  vi.stubEnv("BETTER_AUTH_URL", "https://tinkroo.test");
  await pay({ refundStatus: "due" });
  stripe.create.mockRejectedValue(new Error("Stripe is down"));
  await refundOrder(ORDER);
  vi.mocked(send).mockResolvedValueOnce({
    name: "monthly_quota_exceeded",
    statusCode: 429,
    message: "No emails left this month",
  });
  const email = {
    type: "refundStuck",
    orderId: ORDER,
    paymentId: INTENT,
  } as const;
  await expect(sendEmail(email)).rejects.toThrow("monthly_quota_exceeded");
  await refundOrder(ORDER);
  const results = await Promise.allSettled(
    vi.mocked(start).mock.results.map((r) => r.value),
  );
  expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
  // Sent this time, so the token stays
  await sendEmail(email);
  expect(tokens.size).toBe(1);
});

test("the email about a stuck refund outlasts an hour without email", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://tinkroo.test");
  vi.mocked(send).mockResolvedValueOnce({
    name: "internal_server_error",
    statusCode: 500,
    message: "Resend is down",
  });
  const error: unknown = await sendEmail({
    type: "refundStuck",
    orderId: ORDER,
    paymentId: INTENT,
  }).catch((e) => e);
  if (!RetryableError.is(error)) throw error;
  expect(error.retryAfter.getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);
});
