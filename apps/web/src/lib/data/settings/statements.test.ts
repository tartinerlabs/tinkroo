import { expect, test } from "vitest";
import {
  buildStatements,
  type StatementPayment,
  singaporeMonth,
} from "./statements";

/** S$ 100 print: the customer pays S$ 100.50, Tinkroo keeps 5%, the Maker gets S$ 95. */
const payment: StatementPayment = {
  orderId: "TK-1",
  title: "Hex wall shelf",
  paidAt: new Date("2026-11-10T04:00:00Z"),
  amountCents: 10_050,
  quoteCents: 10_000,
  commissionCents: 500,
  refundedCents: 0,
  refundedAt: null,
  disputedAt: null,
  disputeReversedCents: 0,
};

const totals = (payments: StatementPayment[]) =>
  buildStatements(payments).map(({ lines, ...total }) => total);

test("a month starts at midnight in Singapore, 4 pm the day before in UTC", () => {
  expect(singaporeMonth(new Date("2026-11-30T15:59:59.999Z"))).toBe("2026-11");
  expect(singaporeMonth(new Date("2026-11-30T16:00:00Z"))).toBe("2026-12");
  expect(singaporeMonth(new Date("2026-12-31T16:00:00Z"))).toBe("2027-01");
});

test("no payments make no statements", () => {
  expect(buildStatements([])).toEqual([]);
});

test("each month adds up its own payments, newest month first", () => {
  const paidAt = (iso: string) => new Date(iso);
  expect(
    totals([
      payment,
      { ...payment, paidAt: paidAt("2026-11-30T16:00:00Z") },
      { ...payment, paidAt: paidAt("2026-11-30T15:59:00Z") },
    ]),
  ).toEqual([
    {
      month: "2026-12",
      jobs: 1,
      priceCents: 10_000,
      feeCents: 500,
      returnedCents: 0,
      earnedCents: 9500,
    },
    {
      month: "2026-11",
      jobs: 2,
      priceCents: 20_000,
      feeCents: 1000,
      returnedCents: 0,
      earnedCents: 19_000,
    },
  ]);
});

test("lines are in the order they happened", () => {
  const [statement] = buildStatements([
    { ...payment, orderId: "TK-2", paidAt: new Date("2026-11-20T04:00:00Z") },
    payment,
  ]);
  expect(statement.lines.map((l) => l.orderId)).toEqual(["TK-1", "TK-2"]);
});

test("a full refund in the same month leaves nothing earned and no job", () => {
  expect(
    totals([
      {
        ...payment,
        refundedCents: 10_050,
        refundedAt: new Date("2026-11-12T04:00:00Z"),
      },
    ]),
  ).toEqual([
    {
      month: "2026-11",
      jobs: 0,
      priceCents: 10_000,
      feeCents: 500,
      returnedCents: 9500,
      earnedCents: 0,
    },
  ]);
});

test("a refund in a later Singapore month leaves the first month as it was", () => {
  // Still November in UTC
  const refundedAt = new Date("2026-11-30T16:00:00Z");
  const statements = buildStatements([
    { ...payment, refundedCents: 10_050, refundedAt },
  ]);
  expect(statements).toMatchObject([
    {
      month: "2026-12",
      jobs: 0,
      priceCents: 0,
      feeCents: 0,
      returnedCents: 9500,
      earnedCents: -9500,
    },
    { month: "2026-11", jobs: 1, returnedCents: 0, earnedCents: 9500 },
  ]);
  expect(statements[0].lines).toEqual([
    {
      orderId: "TK-1",
      title: "Hex wall shelf",
      at: "2026-11-30T16:00:00.000Z",
      priceCents: 0,
      feeCents: 0,
      returnedCents: 9500,
      earnedCents: -9500,
    },
  ]);
});

test("a part refund takes back the same part of the Maker's share", () => {
  // A third of S$ 100.50 is S$ 33.50; a third of S$ 95 is S$ 31.67
  expect(
    totals([
      {
        ...payment,
        refundedCents: 3350,
        refundedAt: new Date("2026-11-12T04:00:00Z"),
      },
    ]),
  ).toMatchObject([{ jobs: 1, returnedCents: 3167, earnedCents: 6333 }]);
});

test("a lost dispute takes back what was reversed, in the month it was opened", () => {
  expect(
    totals([
      {
        ...payment,
        disputedAt: new Date("2026-12-05T04:00:00Z"),
        disputeReversedCents: 9500,
      },
    ]),
  ).toMatchObject([
    { month: "2026-12", jobs: 0, returnedCents: 9500, earnedCents: -9500 },
    { month: "2026-11", jobs: 1, returnedCents: 0, earnedCents: 9500 },
  ]);
});

test("a dispute that isn't lost changes nothing", () => {
  expect(
    totals([{ ...payment, disputedAt: new Date("2026-12-05T04:00:00Z") }]),
  ).toMatchObject([{ month: "2026-11", jobs: 1, earnedCents: 9500 }]);
});

/** Half refunded, then the bank took the other half for a lost dispute. */
const refundedAndDisputed: StatementPayment = {
  ...payment,
  refundedCents: 5025,
  refundedAt: new Date("2026-11-12T04:00:00Z"),
  disputedAt: new Date("2026-11-20T04:00:00Z"),
  disputeReversedCents: 4750,
};

test("a part refund and a lost dispute both count", () => {
  expect(totals([refundedAndDisputed])).toEqual([
    {
      month: "2026-11",
      jobs: 0,
      priceCents: 10_000,
      feeCents: 500,
      returnedCents: 9500,
      earnedCents: 0,
    },
  ]);
});

test("a part refund and a lost dispute each count in their own month", () => {
  expect(
    totals([
      { ...refundedAndDisputed, disputedAt: new Date("2026-12-05T04:00:00Z") },
    ]),
  ).toMatchObject([
    { month: "2026-12", jobs: 0, returnedCents: 4750, earnedCents: -4750 },
    { month: "2026-11", jobs: 1, returnedCents: 4750, earnedCents: 4750 },
  ]);
});
