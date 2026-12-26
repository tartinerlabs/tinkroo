import "@web/test/edges";
import { POST as stripeWebhook } from "@web/app/api/stripe/webhook/route";
import { db } from "@web/db";
import { orderChatMessages } from "@web/db/schema/orders";
import { issueRefunds, syncPayment } from "@web/lib/payments";
import { finishBackgroundWork } from "@web/test/background";
import {
  addCustomer,
  addMaker,
  addOrder,
  addPayment,
  getOrder,
  getPayments,
  startAgain,
} from "@web/test/fixtures";
import { as } from "@web/test/session";
import {
  allRefunds,
  bankReturnsRefund,
  failNext,
  getStripe,
  intentIds,
  pay,
} from "@web/test/stripe";
import { together } from "@web/test/together";
import { eq } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { cancelOrder } from "./customer-orders";
import { releaseJob } from "./jobs";
import { confirmPayment, startPayment } from "./payment";

let customerId: string;
let makerId: string;

beforeEach(async () => {
  await startAgain();
  customerId = await addCustomer();
  makerId = await addMaker();
  // The webhook refuses events when it has no secret to check them with
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "test");
  // Failed calls to Stripe are logged
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(startAgain);

const addOwnOrder = (state: "accepted" | "paid") =>
  addOrder(state, { customerId, makerIds: [makerId] });
const cancel = (id: string) => () => as(customerId, () => cancelOrder(id));
const release = (id: string) => () =>
  as(makerId, () => releaseJob(id, "My printer broke"));

/** What Stripe sends us, as Stripe sends it. */
const stripeSends = (type: string, object: { id: string }) =>
  stripeWebhook(
    new Request("https://tinkroo.test/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "test" },
      body: JSON.stringify({
        id: `evt_${crypto.randomUUID()}`,
        object: "event",
        type,
        data: { object },
      }),
    }),
  );

/** The order's one payment went back to the customer, once. */
async function expectRefundedOnce(id: string) {
  const payments = await getPayments(id);
  expect(payments).toMatchObject([
    {
      status: "succeeded",
      refundStatus: "succeeded",
      refundedCents: payments[0].amountCents,
    },
  ]);
  expect(allRefunds()).toMatchObject([
    {
      id: payments[0].stripeRefundId,
      payment_intent: payments[0].stripePaymentIntentId,
    },
  ]);
}

describe("if two payments succeed, one is kept and one is refunded", () => {
  async function expectOneKept(id: string, keptIntentId?: string) {
    await finishBackgroundWork();
    const payments = await getPayments(id);
    expect(payments.map((payment) => payment.status)).toEqual([
      "succeeded",
      "succeeded",
    ]);
    const kept = payments.filter((payment) => payment.refundStatus === null);
    const returned = payments.filter(
      (payment) => payment.refundStatus === "succeeded",
    );
    expect(kept).toHaveLength(1);
    expect(returned).toHaveLength(1);
    if (keptIntentId) expect(kept[0].stripePaymentIntentId).toBe(keptIntentId);
    expect(allRefunds()).toMatchObject([
      {
        payment_intent: returned[0].stripePaymentIntentId,
        amount: returned[0].amountCents,
      },
    ]);
    expect((await getOrder(id)).status).toBe("accepted");
  }

  test.each([
    [0, 1],
    [1, 0],
  ])("when Stripe reports payments %i and %i together", async (...indexes) => {
    const id = await addOwnOrder("accepted");
    const payments = [await addPayment(id), await addPayment(id)];
    for (const { intentId } of payments) pay(intentId);
    const order = indexes.map((index) => payments[index].intentId);
    const answers = await together(
      { table: "orders", id },
      order.map((id) => () => stripeSends("payment_intent.succeeded", { id })),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    await expectOneKept(id, order[0]);
  });

  test("when the customer's page checks one as Stripe reports both", async () => {
    for (let run = 0; run < 10; run++) {
      await startAgain();
      customerId = await addCustomer();
      makerId = await addMaker();
      const id = await addOwnOrder("accepted");
      const payments = [await addPayment(id), await addPayment(id)];
      for (const { intentId } of payments) pay(intentId);
      await Promise.all([
        as(customerId, () => confirmPayment(id)),
        ...payments.map(({ intentId }) => syncPayment(intentId)),
      ]);
      await expectOneKept(id);
    }
  });

  test("and one payment reported twice at once is kept", async () => {
    const id = await addOwnOrder("accepted");
    const { intentId } = await addPayment(id);
    pay(intentId);
    await together({ table: "orders", id }, [
      () => syncPayment(intentId),
      () => syncPayment(intentId),
    ]);
    await finishBackgroundWork();
    expect(await getPayments(id)).toMatchObject([
      { status: "succeeded", refundStatus: null },
    ]);
    expect(allRefunds()).toEqual([]);
    const messages = await db
      .select({ text: orderChatMessages.text })
      .from(orderChatMessages)
      .where(eq(orderChatMessages.orderId, id));
    expect(
      messages.filter(({ text }) => text?.startsWith("Paid with")),
    ).toHaveLength(1);
  });

  test("and two tabs that start to pay get the same payment", async () => {
    const id = await addOwnOrder("accepted");
    // Neither gets an answer until both have asked Stripe for a payment
    const { paymentIntents } = getStripe();
    const create = paymentIntents.create.bind(paymentIntents);
    let asked = 0;
    vi.spyOn(paymentIntents, "create").mockImplementation(async (...args) => {
      asked++;
      await vi.waitFor(() => expect(asked).toBe(2));
      return create(...args);
    });
    const tab = () => as(customerId, () => startPayment(id));
    const [first, second] = await Promise.all([tab(), tab()]);
    expect(first.ok && first.data.clientSecret).toBeTruthy();
    expect(second.ok && second.data.clientSecret).toBe(
      first.ok && first.data.clientSecret,
    );
    expect(intentIds()).toHaveLength(1);
    expect(await getPayments(id)).toHaveLength(1);
  });

  test.each([
    "cancel",
    "payment",
  ])("and a payment for an order cancelled at the same time is refunded, %s first", async (first) => {
    const id = await addOwnOrder("accepted");
    const { intentId } = await addPayment(id);
    pay(intentId);
    const calls: (() => Promise<unknown>)[] = [
      cancel(id),
      () => syncPayment(intentId),
    ];
    if (first === "payment") calls.reverse();
    await together({ table: "orders", id }, calls);
    await finishBackgroundWork();
    expect((await getOrder(id)).status).toBe("cancelled");
    await expectRefundedOnce(id);
  });
});

describe("a refund is issued once", () => {
  test("when the Maker releases the job twice at once", async () => {
    const id = await addOwnOrder("paid");
    const results = await together({ table: "orders", id }, [
      release(id),
      release(id),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    await finishBackgroundWork();
    await expectRefundedOnce(id);
  });

  test("when it is tried many times at once", async () => {
    const id = await addOwnOrder("paid");
    failNext("down");
    await release(id)();
    await Promise.all([1, 2, 3].map(() => issueRefunds(id)));
    await finishBackgroundWork();
    await issueRefunds(id);
    await expectRefundedOnce(id);
  });

  test("when Stripe made it but its answer was lost", async () => {
    const id = await addOwnOrder("paid");
    failNext("no answer");
    await release(id)();
    expect(allRefunds()).toHaveLength(1);
    await issueRefunds(id);
    await finishBackgroundWork();
    await expectRefundedOnce(id);
  });

  test.each([
    ["cancelled", cancel],
    ["released", release],
  ])("and without anyone asking again, when Stripe was down as the order was %s", async (_, end) => {
    const id = await addOwnOrder("paid");
    failNext("down");
    expect((await end(id)()).ok).toBe(true);
    await finishBackgroundWork();
    await expectRefundedOnce(id);
  });

  test("and made again after the customer's bank returns it", async () => {
    const id = await addOwnOrder("paid");
    await cancel(id)();
    await finishBackgroundWork();
    const [returned] = allRefunds();
    bankReturnsRefund(returned.id);
    // Stripe reports it twice. The second must not start another refund
    for (const type of ["refund.failed", "refund.updated"]) {
      const answer = await stripeSends(type, returned);
      expect(answer.status).toBe(200);
      await finishBackgroundWork();
    }
    const refunds = allRefunds();
    expect(refunds.map((refund) => refund.status)).toEqual([
      "failed",
      "succeeded",
    ]);
    expect(await getPayments(id)).toMatchObject([
      { refundStatus: "succeeded", stripeRefundId: refunds[1].id },
    ]);
  });
});
