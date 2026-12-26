import { expect, test } from "vitest";
import * as pricing from "./pricing";
import type { MakerPrices } from "./types";

const prices: MakerPrices = {
  minOrderCents: 500,
  setupFeeCents: 200,
  perGramCents: { pla: 5, petg: 8 },
  longPrintPerHourCents: 50,
  multiColourPerModelCents: 0,
  urgentPercent: 0,
};

const line = {
  material: "pla",
  quantity: 1,
  gramsEach: 100,
  minutesEach: 60,
} as const;

test("Tinkroo charges the customer S$ 0.50 and the Maker 5%", () => {
  expect(pricing.SERVICE_FEE_CENTS).toBe(50);
  expect(pricing.MAKER_COMMISSION_PERCENT).toBe(5);
});

test("an estimate is the grams of every piece at the Maker's rate, plus one setup fee", () => {
  // PLA 2 × 100 g + 1 × 50 g = 250 g × 5c = 1250c, PETG 100 g × 8c = 800c
  const estimate = pricing.makerEstimate(prices, [
    { ...line, quantity: 2 },
    { ...line, material: "petg" },
    { ...line, gramsEach: 50 },
  ]);
  expect(estimate).toEqual({
    cents: 2250,
    // 1912.50 down and 2587.50 up, to whole dollars
    lowCents: 1900,
    highCents: 2600,
    breakdown: [
      { label: "PLA, 250 g at S$ 0.05 a gram", cents: 1250 },
      { label: "PETG, 100 g at S$ 0.08 a gram", cents: 800 },
      { label: "Setup fee", cents: 200 },
    ],
  });
});

test.each([
  { hours: "exactly 10 h", minutesEach: 600, quantity: 1, cents: undefined },
  // Every hour is charged, not only those after the tenth
  { hours: "10 h 1 min", minutesEach: 601, quantity: 1, cents: 11 * 50 },
  { hours: "12 h, twice", minutesEach: 720, quantity: 2, cents: 24 * 50 },
  // Three separate prints of 5 hours aren't one long print
  { hours: "5 h, 3 times", minutesEach: 300, quantity: 3, cents: undefined },
])("the long-print rate for $hours", ({ minutesEach, quantity, cents }) => {
  const estimate = pricing.makerEstimate(prices, [
    { ...line, minutesEach, quantity },
  ]);
  const longPrint = estimate?.breakdown.find(
    (b) => b.label === "Prints over 10 hours",
  );
  expect(longPrint?.cents).toBe(cents);
  expect(estimate?.cents).toBe(quantity * 500 + 200 + (cents ?? 0));
});

test("long prints on separate lines add up", () => {
  // 11 h and 12 h at 50c an hour
  const estimate = pricing.makerEstimate(prices, [
    { ...line, minutesEach: 660 },
    { ...line, minutesEach: 720 },
  ]);
  expect(estimate?.breakdown.at(-1)).toEqual({
    label: "Prints over 10 hours",
    cents: 23 * 50,
  });
});

test("fees the Maker set to zero aren't listed", () => {
  const estimate = pricing.makerEstimate(
    { ...prices, setupFeeCents: 0, longPrintPerHourCents: 0 },
    [{ ...line, minutesEach: 720 }],
  );
  expect(estimate?.breakdown).toEqual([
    { label: "PLA, 100 g at S$ 0.05 a gram", cents: 500 },
  ]);
});

test("part grams are charged to the nearest cent", () => {
  // 100.3 g × 5c = 501.5c, and 100.25 g × 5c = 501.25c
  const breakdown = (gramsEach: number) =>
    pricing.makerEstimate(prices, [{ ...line, gramsEach }])?.breakdown[0];
  expect(breakdown(100.3)).toEqual({
    label: "PLA, 100 g at S$ 0.05 a gram",
    cents: 502,
  });
  expect(breakdown(100.25)?.cents).toBe(501);
});

test("a small order is topped up to the Maker's minimum", () => {
  // 100 g × 5c + 200c setup = 700c, 300c short
  const estimate = pricing.makerEstimate({ ...prices, minOrderCents: 1000 }, [
    line,
  ]);
  expect(estimate).toMatchObject({
    cents: 1000,
    lowCents: 800,
    highCents: 1200,
  });
  expect(estimate?.breakdown.at(-1)).toEqual({
    label: "Minimum order",
    cents: 300,
  });
});

test("an order at the minimum gets no top-up", () => {
  const estimate = pricing.makerEstimate({ ...prices, minOrderCents: 700 }, [
    line,
  ]);
  expect(estimate?.cents).toBe(700);
  expect(estimate?.breakdown.map((b) => b.label)).not.toContain(
    "Minimum order",
  );
});

test.each([
  { cents: 2000, lowCents: 1700, highCents: 2300 },
  // Exact dollars stay as they are
  { cents: 14_000, lowCents: 11_900, highCents: 16_100 },
  { cents: 2001, lowCents: 1700, highCents: 2400 },
])("the range around $cents cents is in whole dollars", (expected) => {
  const estimate = pricing.makerEstimate(
    { ...prices, setupFeeCents: 0, minOrderCents: expected.cents },
    [line],
  );
  expect(estimate).toMatchObject(expected);
});

test("there is no estimate when a model isn't measured or a material has no rate", () => {
  expect(
    pricing.makerEstimate(prices, [line, { ...line, gramsEach: undefined }]),
  ).toBeUndefined();
  expect(
    pricing.makerEstimate(prices, [{ ...line, minutesEach: undefined }]),
  ).toBeUndefined();
  expect(
    pricing.makerEstimate(prices, [line, { ...line, material: "tpu" }]),
  ).toBeUndefined();
});

test("Tinkroo's commission is 5% of the Maker's total, half cents up", () => {
  expect(pricing.commissionOn(10_000)).toBe(500);
  expect(pricing.commissionOn(1250)).toBe(63);
  expect(pricing.commissionOn(1249)).toBe(62);
  expect(pricing.commissionOn(0)).toBe(0);
});
