import { canCancel, toAppOrder, toChatMessages } from "@mobile/data/orders";
import type { Order } from "@web/lib/data/types";
import { expect, test } from "vitest";

/** One Black PLA model, accepted by Jun Hao and paid. */
const order = (changes: object = {}) =>
  ({
    id: "TK-1041",
    title: "Hex wall shelf",
    status: "accepted",
    createdAt: "2026-12-07T02:00:00Z",
    round: 1,
    models: 1,
    pieces: 2,
    lines: [
      {
        name: "Hex wall shelf",
        material: "pa-cf",
        colour: { id: "black", name: "Black", hex: "#1d1e22" },
        quantity: 2,
        sourceUrl: "https://www.printables.com/model/1",
      },
    ],
    events: [
      { status: "requested", at: "2026-12-07T02:00:00Z" },
      { status: "accepted", at: "2026-12-08T02:00:00Z" },
    ],
    owner: {
      id: "maker-1",
      name: "Jun Hao T.",
      initials: "JH",
      area: "Bugis",
      printer: "Prusa XL",
      printsDone: 3,
    },
    quote: { totalCents: 1250 },
    serviceFeeCents: 50,
    payment: {
      method: "apple_pay",
      at: "2026-12-08T04:00:00Z",
      totalCents: 1300,
      receiptNumber: "R-1",
    },
    candidates: [],
    askedBefore: [],
    acceptedAt: "2026-12-08T02:00:00Z",
    ...changes,
  }) as unknown as Order;

/** The last round ended with this cause. */
const released = (cause: string) =>
  toAppOrder(
    order({
      status: "released",
      owner: undefined,
      payment: undefined,
      release: {
        ownerName: "Jun Hao T.",
        reason: "",
        at: "2026-12-09T02:00:00Z",
        cause,
      },
      events: [
        { status: "requested", at: "2026-12-07T02:00:00Z" },
        { status: "released", at: "2026-12-09T02:00:00Z" },
      ],
    }),
    [],
  );

test("shows an accepted, paid order", () => {
  expect(toAppOrder(order(), [])).toMatchObject({
    status: "accepted",
    awaitingPayment: false,
    total: "S$ 13.00",
    serviceFee: "S$ 0.50",
    payment: { method: "Apple Pay" },
    summary: "PA-CF · Black · ×2 · Jun Hao T., Bugis",
    lines: [{ material: "PA-CF", colour: "Black", hex: "#1d1e22" }],
  });
});

test("asks for payment on an accepted, unpaid order", () => {
  expect(toAppOrder(order({ payment: undefined }), [])).toMatchObject({
    awaitingPayment: true,
    total: "S$ 13.00",
  });
});

test("leaves out a cancelled order", () => {
  expect(toAppOrder(order({ status: "cancelled" }), [])).toBeNull();
});

test.each([
  ["requested", true],
  ["expired", true],
  ["released", true],
  ["accepted", false],
  ["printing", false],
  ["ready", false],
  ["collected", false],
] as const)("a customer can cancel a %s order: %s", (status, can) => {
  expect(canCancel({ status })).toBe(can);
});

test("says why an order came back", () => {
  const app = released("priceDeclined");
  expect(app?.summary).toBe(
    "1 model · 2 pieces · You declined the price, choose again",
  );
  expect(app?.timeline[1]).toEqual({
    label: "You declined Jun Hao’s price",
    date: "9 Dec",
  });
});

test("accepts a release cause from a newer server", () => {
  const app = released("makerSuspended");
  expect(app?.summary).toBe(
    "1 model · 2 pieces · It came back to you, choose again",
  );
  expect(app?.timeline[1].label).toBe("Your order came back to you");
});

test("accepts a status from a newer server, with or without a Maker", () => {
  expect(toAppOrder(order({ status: "picking" }), [])?.summary).toBe(
    "PA-CF · Black · ×2 · Jun Hao T., Bugis",
  );
  expect(
    toAppOrder(order({ status: "picking", owner: undefined }), [])?.summary,
  ).toBe("PA-CF · Black · ×2");
});

test("accepts a payment method from a newer server", () => {
  const payment = { ...order().payment, method: "paynow" };
  expect(toAppOrder(order({ payment }), [])?.payment?.method).toBe(
    "your chosen method",
  );
});

test("puts a divider before the first unread message", () => {
  const at = "2026-12-08T02:12:00Z";
  const chat = {
    firstUnreadId: "2",
    messages: [
      { id: "1", kind: "mine", text: "Hi", at },
      { id: "2", kind: "theirs", text: "Hello", at },
      { id: "3", kind: "reminder", text: "Pickup is today", at },
    ],
  } as unknown as Parameters<typeof toChatMessages>[0];
  expect(
    toChatMessages(chat).map(({ kind, text, time }) => [kind, text, time]),
  ).toEqual([
    ["mine", "Hi", "8 Dec 10:12"],
    ["divider", "1 new", undefined],
    ["theirs", "Hello", "8 Dec 10:12"],
    // An unknown kind reads as a note, not as the Maker's words
    ["system", "Pickup is today", undefined],
  ]);
});
