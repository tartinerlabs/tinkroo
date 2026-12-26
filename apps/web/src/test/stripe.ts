import type Stripe from "stripe";

type Refund = Pick<
  Stripe.Refund,
  "id" | "amount" | "created" | "payment_intent" | "status"
>;
type Intent = Pick<
  Stripe.PaymentIntent,
  | "id"
  | "amount"
  | "application_fee_amount"
  | "client_secret"
  | "created"
  | "customer"
  | "status"
>;

let count = 0;
const intents = new Map<string, Intent>();
const refunds = new Map<string, Refund>();
/** What each idempotency key made, and with which details. */
const made = new Map<string, { details: string; object: { id: string } }>();
let failures: ("down" | "no answer")[] = [];

const now = () => Math.floor(Date.now() / 1000);
/** Lets other calls run in between, as a real request does. */
const travel = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Makes an object once per idempotency key: the same key gives the same object
 * back, and the same key with other details is refused, as Stripe does.
 */
async function createOnce<T extends { id: string }>(
  params: unknown,
  options: { idempotencyKey?: string } | undefined,
  store: Map<string, T>,
  make: () => T,
): Promise<T> {
  await travel();
  const failure = failures.shift();
  if (failure === "down") throw new Error("Stripe is down");
  const key = options?.idempotencyKey ?? crypto.randomUUID();
  const details = JSON.stringify(params);
  const before = made.get(key);
  if (before && before.details !== details)
    throw new Error(`Idempotency key ${key} used again with other details`);
  // The first answer again, even if the object changed since
  if (before) return { ...(before.object as T) };
  const object = make();
  made.set(key, { details, object });
  store.set(object.id, object);
  if (failure === "no answer") throw new Error("Stripe's answer was lost");
  return { ...object };
}

async function find<T>(store: Map<string, T>, id: string): Promise<T> {
  await travel();
  const found = store.get(id);
  if (!found) throw new Error(`Stripe has no ${id}`);
  return { ...found };
}

const client = {
  paymentIntents: {
    create: (
      params: Stripe.PaymentIntentCreateParams,
      options?: { idempotencyKey?: string },
    ) =>
      createOnce(params, options, intents, () => {
        const id = `pi_${++count}`;
        return {
          id,
          amount: params.amount,
          application_fee_amount: params.application_fee_amount ?? null,
          client_secret: `${id}_secret`,
          created: now(),
          customer: null,
          status: "requires_payment_method",
        };
      }),
    retrieve: (id: string) => find(intents, id),
    update: async (id: string, { customer }: { customer: string }) => {
      const intent = { ...(await find(intents, id)), customer };
      intents.set(id, intent);
      return { ...intent };
    },
    cancel: async (id: string) => {
      const intent = await find(intents, id);
      if (intent.status === "succeeded")
        throw new Error(`${id} is paid, so it can't be cancelled`);
      intents.set(id, { ...intent, status: "canceled" });
      return { ...intent, status: "canceled" };
    },
  },
  /**
   * Stripe itself refuses to refund a payment twice. This one does it, so a
   * test sees when we ask for it.
   */
  refunds: {
    create: (
      params: Stripe.RefundCreateParams,
      options?: { idempotencyKey?: string },
    ) =>
      createOnce(params, options, refunds, () => ({
        id: `re_${++count}`,
        amount: intents.get(params.payment_intent ?? "")?.amount ?? 0,
        created: now(),
        payment_intent: params.payment_intent ?? null,
        status: "succeeded",
      })),
    retrieve: (id: string) => find(refunds, id),
    /** Newest first, as Stripe lists them. */
    list: async ({ payment_intent }: Stripe.RefundListParams) => {
      await travel();
      return {
        data: [...refunds.values()]
          .filter((refund) => refund.payment_intent === payment_intent)
          .map((refund) => ({ ...refund }))
          .reverse(),
      };
    },
  },
  customers: { create: async () => ({ id: `cus_${++count}` }) },
  customerSessions: { create: async () => ({ client_secret: "cuss_secret" }) },
  webhooks: {
    constructEventAsync: async (payload: string) => JSON.parse(payload),
  },
};

/** Stands in for lib/stripe. */
export const getStripe = () => client as unknown as Stripe;

/** The customer pays: Stripe has the money, and we haven't heard of it yet. */
export function pay(intentId: string) {
  const intent = intents.get(intentId);
  if (!intent) throw new Error(`Stripe has no ${intentId}`);
  if (intent.status === "canceled")
    throw new Error(`${intentId} is cancelled, so it can't be paid`);
  intents.set(intentId, { ...intent, status: "succeeded" });
}

/** Stripe says a refund it had accepted didn't reach the customer's bank. */
export function bankReturnsRefund(refundId: string) {
  const refund = refunds.get(refundId);
  if (!refund) throw new Error(`Stripe has no ${refundId}`);
  refunds.set(refundId, { ...refund, status: "failed" });
}

/**
 * The next create calls fail, one per entry: "down" before anything happened,
 * "no answer" after Stripe did it.
 */
export function failNext(...next: typeof failures) {
  failures = next;
}

export const intentIds = () => [...intents.keys()];

/** Every refund ever made, also ones the bank returned. */
export const allRefunds = () => [...refunds.values()];

export function resetStripe() {
  intents.clear();
  refunds.clear();
  made.clear();
  failures = [];
}
