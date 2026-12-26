import "@web/test/edges";
import { db } from "@web/db";
import {
  orderCandidates,
  orderChatMessages,
  orderChats,
} from "@web/db/schema/orders";
import { finishBackgroundWork } from "@web/test/background";
import {
  addCustomer,
  addMaker,
  addOrder,
  getOrder,
  getPayments,
  QUOTE_CENTS,
  startAgain,
  timesReached,
} from "@web/test/fixtures";
import { alerts } from "@web/test/push";
import { as } from "@web/test/session";
import { allRefunds } from "@web/test/stripe";
import { together } from "@web/test/together";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { cancelOrder } from "./customer-orders";
import { startPrinting } from "./jobs";
import { acceptRequest } from "./requests";

/** Races that aren't lined up on a lock, so each run mixes differently. */
const FREE_RUNS = 20;

let customerId: string;
let makerIds: string[];

beforeEach(async () => {
  await startAgain();
  customerId = await addCustomer();
  makerIds = [await addMaker(), await addMaker(), await addMaker()];
});
afterAll(startAgain);

const accept = (id: string, makerId: string) => () =>
  as(makerId, () =>
    acceptRequest(id, "2030-01-02", { totalCents: QUOTE_CENTS }),
  );
const cancel = (id: string) => () => as(customerId, () => cancelOrder(id));

describe("an order has at most one Maker", () => {
  async function expectOnlyMaker(
    id: string,
    order: string[],
    results: Awaited<ReturnType<typeof acceptRequest>>[],
  ) {
    const winners = order.filter((_, index) => results[index].ok);
    expect(winners).toHaveLength(1);
    expect(await getOrder(id)).toMatchObject({
      status: "accepted",
      makerUserId: winners[0],
    });
    for (const result of results)
      if (!result.ok) expect(result.code).toBe("taken");
    const candidates = await db
      .select()
      .from(orderCandidates)
      .where(eq(orderCandidates.orderId, id));
    for (const { makerUserId, state } of candidates)
      expect(state).toBe(makerUserId === winners[0] ? "accepted" : "cleared");
    const chats = await db
      .select({ makerUserId: orderChats.makerUserId })
      .from(orderChats)
      .where(eq(orderChats.orderId, id));
    expect(chats).toEqual([{ makerUserId: winners[0] }]);
    expect(await timesReached(id, "accepted")).toBe(1);
  }

  test.each([
    [0, 1, 2],
    [1, 2, 0],
    [2, 1, 0],
  ])("when Makers %i, %i and %i accept together", async (...indexes) => {
    const order = indexes.map((index) => makerIds[index]);
    const id = await addOrder("requested", { customerId, makerIds });
    const results = await together(
      { table: "orders", id },
      order.map((makerId) => accept(id, makerId)),
    );
    await expectOnlyMaker(id, order, results);
    expect(results[0].ok).toBe(true);
  });

  test("when three Makers accept at once, many times", async () => {
    for (let run = 0; run < FREE_RUNS; run++) {
      const id = await addOrder("requested", { customerId, makerIds });
      const results = await Promise.all(
        makerIds.map((makerId) => accept(id, makerId)()),
      );
      await expectOnlyMaker(id, makerIds, results);
    }
  });

  test("when one Maker taps Accept twice", async () => {
    const id = await addOrder("requested", { customerId, makerIds });
    const results = await together({ table: "orders", id }, [
      accept(id, makerIds[0]),
      accept(id, makerIds[0]),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    expect(await timesReached(id, "accepted")).toBe(1);
  });
});

describe("a cancelled order cannot be accepted", () => {
  test("after it was cancelled", async () => {
    const id = await addOrder("requested", { customerId, makerIds });
    expect(await cancel(id)()).toMatchObject({ ok: true });
    expect(await accept(id, makerIds[0])()).toMatchObject({
      ok: false,
      code: "cancelled",
    });
    expect(await getOrder(id)).toMatchObject({
      status: "cancelled",
      makerUserId: null,
    });
  });

  test("when the cancel is just ahead of the accept", async () => {
    const id = await addOrder("requested", { customerId, makerIds });
    const [cancelled, accepted] = await together<
      Awaited<ReturnType<typeof acceptRequest | typeof cancelOrder>>
    >({ table: "orders", id }, [cancel(id), accept(id, makerIds[0])]);
    expect(cancelled.ok).toBe(true);
    expect(accepted).toMatchObject({ ok: false, code: "cancelled" });
    expect(await getOrder(id)).toMatchObject({
      status: "cancelled",
      makerUserId: null,
    });
    expect(await timesReached(id, "accepted")).toBe(0);
  });

  test("when the accept is just ahead, the order still ends cancelled", async () => {
    const id = await addOrder("requested", { customerId, makerIds });
    const results = await together<
      Awaited<ReturnType<typeof acceptRequest | typeof cancelOrder>>
    >({ table: "orders", id }, [accept(id, makerIds[0]), cancel(id)]);
    expect(results.map((result) => result.ok)).toEqual([true, true]);
    expect((await getOrder(id)).status).toBe("cancelled");
    // The Maker thought they had the job
    expect(
      alerts.filter(({ push }) => push.kind === "customerCancelled"),
    ).toMatchObject([{ to: makerIds[0] }]);
    const messages = await db
      .select({ text: orderChatMessages.text })
      .from(orderChatMessages)
      .where(eq(orderChatMessages.orderId, id));
    expect(
      messages.filter(({ text }) => text?.includes("cancelled the order")),
    ).toHaveLength(1);
  });

  test("when both happen at once, many times", async () => {
    for (let run = 0; run < FREE_RUNS; run++) {
      const id = await addOrder("requested", { customerId, makerIds });
      const [accepted, cancelled] = await Promise.all([
        accept(id, makerIds[0])(),
        cancel(id)(),
      ]);
      expect(cancelled.ok).toBe(true);
      expect((await getOrder(id)).status).toBe("cancelled");
      expect(await timesReached(id, "accepted")).toBe(accepted.ok ? 1 : 0);
    }
  });
});

describe("a printing order cannot be cancelled", () => {
  const print = (id: string) => () => as(makerIds[0], () => startPrinting(id));

  async function expectKept(id: string, status: string) {
    await finishBackgroundWork();
    expect((await getOrder(id)).status).toBe(status);
    expect(await getPayments(id)).toMatchObject([
      { status: "succeeded", refundStatus: null },
    ]);
    expect(allRefunds()).toEqual([]);
  }

  test("while it prints", async () => {
    const id = await addOrder("printing", { customerId, makerIds });
    expect((await cancel(id)()).ok).toBe(false);
    await expectKept(id, "printing");
  });

  test("when the print starts just ahead of the cancel", async () => {
    const id = await addOrder("paid", { customerId, makerIds });
    const results = await together({ table: "orders", id }, [
      print(id),
      cancel(id),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    await expectKept(id, "printing");
  });

  test.each([
    "ready",
    "handedOver",
    "collected",
  ] as const)("after the print, when it is %s", async (state) => {
    const id = await addOrder(state, { customerId, makerIds });
    const { status } = await getOrder(id);
    expect((await cancel(id)()).ok).toBe(false);
    await expectKept(id, status);
  });

  test("and one cancelled just ahead of the print is not printed", async () => {
    const id = await addOrder("paid", { customerId, makerIds });
    const results = await together({ table: "orders", id }, [
      cancel(id),
      print(id),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, false]);
    await finishBackgroundWork();
    expect(await getOrder(id)).toMatchObject({
      status: "cancelled",
      printingAt: null,
    });
    expect(await getPayments(id)).toMatchObject([
      { status: "succeeded", refundStatus: "succeeded" },
    ]);
    expect(allRefunds()).toHaveLength(1);
  });
});
