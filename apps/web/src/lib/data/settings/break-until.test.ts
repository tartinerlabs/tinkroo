import { expect, test } from "vitest";
import { breakUntil } from "./break-until";

// Midnight in Singapore is 4 pm UTC the day before
test.each([
  { length: "tomorrow", until: "2026-12-26T16:00:00.000Z" },
  { length: "week", until: "2027-01-01T16:00:00.000Z" },
  { length: "fortnight", until: "2027-01-08T16:00:00.000Z" },
] as const)("a $length break ends at midnight in Singapore", ({
  length,
  until,
}) => {
  // Noon on 26 December in Singapore
  const now = new Date("2026-12-26T04:00:00Z");
  expect(breakUntil(length, now).toISOString()).toBe(until);
});

test("tomorrow follows the date in Singapore, not in UTC", () => {
  // One minute before and exactly midnight on 27 December in Singapore
  expect(
    breakUntil("tomorrow", new Date("2026-12-26T15:59:00Z")).toISOString(),
  ).toBe("2026-12-26T16:00:00.000Z");
  expect(
    breakUntil("tomorrow", new Date("2026-12-26T16:00:00Z")).toISOString(),
  ).toBe("2026-12-27T16:00:00.000Z");
});
