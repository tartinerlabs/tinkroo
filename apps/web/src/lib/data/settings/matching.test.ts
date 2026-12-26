import { expect, test } from "vitest";
import { matchMaker } from "./matching";

type Maker = Parameters<typeof matchMaker>[0];
type Request = Parameters<typeof matchMaker>[1];

const now = new Date("2026-12-26T04:00:00Z");

const maker: Maker = {
  breakUntil: null,
  maxJobs: null,
  requestMaxKm: null,
  requestMinCents: null,
  requestMaxPieces: null,
};

const request: Request = {
  now,
  distanceKm: 8,
  pieces: 10,
  estimateCents: 2000,
  openJobs: 3,
  isBlocked: false,
  travelKm: null,
};

test("a Maker with no limits is offered at any distance", () => {
  expect(matchMaker(maker, { ...request, distanceKm: 40 })).toBe("offered");
});

test("a blocked Maker is hidden", () => {
  expect(matchMaker(maker, { ...request, isBlocked: true })).toBe("hidden");
});

test.each<{ limit: string; at: Partial<Maker>; past: Partial<Maker> }>([
  {
    limit: "break",
    at: { breakUntil: now },
    past: { breakUntil: new Date(now.getTime() + 1) },
  },
  { limit: "most jobs", at: { maxJobs: 4 }, past: { maxJobs: 3 } },
  { limit: "distance", at: { requestMaxKm: 8 }, past: { requestMaxKm: 7.9 } },
  {
    limit: "most pieces",
    at: { requestMaxPieces: 10 },
    past: { requestMaxPieces: 9 },
  },
  {
    limit: "smallest order",
    at: { requestMinCents: 2000 },
    past: { requestMinCents: 2001 },
  },
])("the Maker's $limit limit hides them only once it's passed", ({
  at,
  past,
}) => {
  expect(matchMaker({ ...maker, ...at }, request)).toBe("offered");
  expect(matchMaker({ ...maker, ...past }, request)).toBe("hidden");
});

test("an order with no estimate isn't held to the smallest order", () => {
  expect(
    matchMaker(
      { ...maker, requestMinCents: 5000 },
      { ...request, estimateCents: undefined },
    ),
  ).toBe("offered");
});

test("a Maker past the customer's own travel distance is too far", () => {
  expect(matchMaker(maker, { ...request, travelKm: 8 })).toBe("offered");
  expect(matchMaker(maker, { ...request, travelKm: 7.9 })).toBe("tooFar");
});

test("the customer is never told about a Maker who is hidden and too far", () => {
  expect(
    matchMaker({ ...maker, maxJobs: 1 }, { ...request, travelKm: 5 }),
  ).toBe("hidden");
});
