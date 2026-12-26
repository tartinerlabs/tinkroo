import "@web/test/edges";
import { finishBackgroundWork } from "@web/test/background";
import {
  addCustomer,
  addMaker,
  addOrder,
  COLLECTION_CODE,
  getOrder,
  getPayments,
  ORDER_STATES,
  type OrderState,
  QUOTE_CENTS,
  startAgain,
} from "@web/test/fixtures";
import { alerts } from "@web/test/push";
import { as } from "@web/test/session";
import { pay } from "@web/test/stripe";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { listStatements } from "../settings/payouts";
import { exportMyData, getOrderBlock } from "../settings/privacy";
import {
  getJobChat,
  getMyOrderChat,
  sealChatSignal,
  sendChatMessage,
} from "./chat";
import {
  confirmCollected,
  getMyOrder,
  listMyOrders,
  reportProblem,
} from "./customer-orders";
import {
  changePickupWindow,
  confirmHandover,
  getJob,
  getJobFileLink,
  getOwnerNavCounts,
  listMyJobs,
  markReady,
  releaseJob,
  setLinePrinted,
  startPrinting,
} from "./jobs";
import { listMyNotifications } from "./notifications";
import { confirmPayment, startPayment } from "./payment";
import {
  acceptRequest,
  declineRequest,
  dismissRequest,
  getReadyOnOptions,
  getRequest,
  listRequests,
  undoDeclineRequest,
} from "./requests";

let customerId: string;
let makerIds: string[];

beforeEach(async () => {
  await startAgain();
  customerId = await addCustomer();
  makerIds = [await addMaker(), await addMaker()];
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(startAgain);

/** Everything a Maker can read about an order, also through the customer's side. */
const readAll = (makerId: string, id: string) =>
  as(makerId, async () => {
    const job = await getJob(id);
    return {
      job,
      jobs: await listMyJobs(),
      request: await getRequest(id),
      requests: await listRequests(),
      chat: await getJobChat(id),
      chatSignal: await sealChatSignal(id),
      block: await getOrderBlock(id),
      counts: await getOwnerNavCounts(),
      readyOn: await getReadyOnOptions(id),
      files: await Promise.all(
        (job?.files ?? []).map((file) => getJobFileLink(id, file.id)),
      ),
      statements: await listStatements(),
      order: await getMyOrder(id),
      orders: await listMyOrders(),
      orderChat: await getMyOrderChat(id),
      notifications: await listMyNotifications(),
      download: await exportMyData(),
    };
  });

/** The states where the customer needs the code. */
const SHOWS_CODE = new Set<OrderState>([
  "accepted",
  "paid",
  "printing",
  "ready",
  "handedOver",
]);

describe("no Maker can read the collection code", () => {
  test.each(ORDER_STATES)("of an order that is %s", async (state) => {
    const releasedBy = await addMaker();
    const stranger = await addMaker();
    const id = await addOrder(state, { customerId, makerIds, releasedBy });

    const customers = await as(customerId, () => getMyOrder(id));
    expect(JSON.stringify(customers).includes(COLLECTION_CODE)).toBe(
      SHOWS_CODE.has(state),
    );
    for (const makerId of [...makerIds, releasedBy, stranger]) {
      const read = await readAll(makerId, id);
      expect(JSON.stringify(read)).not.toContain(COLLECTION_CODE);
      // Reading nothing would prove nothing
      const canRead = read.job ?? read.request;
      expect(!!canRead, makerId).toBe(makerId !== stranger);
    }
  });

  test("in what each action gives back, from any state", async () => {
    for (const state of ORDER_STATES) {
      const id = await addOrder(state, { customerId, makerIds });
      const lineId = crypto.randomUUID();
      for (const makerId of makerIds) {
        const answers = await as(makerId, async () => [
          await dismissRequest(id),
          await declineRequest(id),
          await undoDeclineRequest(id),
          await setLinePrinted(id, lineId, true),
          await confirmHandover(id, "0000"),
          await changePickupWindow(id, "Sun 3 Jan, 6–9 pm"),
          await markReady(id, "Sun 3 Jan, 6–9 pm"),
          await sendChatMessage(id, "Hello"),
          await startPrinting(id),
          await releaseJob(id, "My printer broke"),
          await acceptRequest(id, "2030-01-02", { totalCents: QUOTE_CENTS }),
        ]);
        expect(JSON.stringify(answers)).not.toContain(COLLECTION_CODE);
      }
    }
    expect(JSON.stringify(alerts)).not.toContain(COLLECTION_CODE);
  });

  test("on the way from the request to the collection", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0.98765);
    const code = "9888";
    // On its own: a random id or a link's signature can have it inside
    const shown = /(?<![\w-])9888(?![\w-])/;
    const [makerId] = makerIds;
    const id = await addOrder("requested", { customerId, makerIds });
    const step = async (
      call: () => Promise<{ ok: boolean }>,
      by: "maker" | "customer",
    ) => {
      const answer = await as(by === "maker" ? makerId : customerId, call);
      expect(answer).toMatchObject({ ok: true });
      await finishBackgroundWork();
      if (by === "maker") expect(JSON.stringify(answer)).not.toMatch(shown);
      for (const reader of makerIds)
        expect(JSON.stringify(await readAll(reader, id))).not.toMatch(shown);
    };

    await step(
      () => acceptRequest(id, "2030-01-02", { totalCents: QUOTE_CENTS }),
      "maker",
    );
    expect((await getOrder(id)).collectionCode).toBe(code);
    await step(() => startPayment(id), "customer");
    const [payment] = await getPayments(id);
    pay(payment.stripePaymentIntentId as string);
    await step(() => confirmPayment(id), "customer");
    await step(() => startPrinting(id), "maker");
    const job = await as(makerId, () => getJob(id));
    for (const line of job?.lines ?? [])
      await step(() => setLinePrinted(id, line.id, true), "maker");
    await step(() => markReady(id, "Sat 2 Jan, 6–9 pm"), "maker");
    await step(() => changePickupWindow(id, "Sun 3 Jan, 6–9 pm"), "maker");
    const wrong = await as(makerId, () => confirmHandover(id, "0000"));
    expect(wrong).toMatchObject({ ok: false, code: "wrong_code" });
    expect(JSON.stringify(wrong)).not.toMatch(shown);
    await step(() => confirmHandover(id, code), "maker");
    await step(() => confirmCollected(id), "customer");
    await step(() => reportProblem(id, "wrong_print"), "customer");
    expect((await getOrder(id)).status).toBe("collected");

    const toMakers = alerts.filter(({ to }) => makerIds.includes(to));
    expect(toMakers).not.toEqual([]);
    expect(JSON.stringify(toMakers)).not.toMatch(shown);
  });
});
