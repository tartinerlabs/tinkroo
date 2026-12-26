import type { ReleaseCause } from "@web/lib/data/types";
import { expect, test } from "vitest";
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatDay,
  formatDimensions,
  formatKm,
  formatMinutes,
  formatMonth,
  formatSgd,
  jobEnding,
  modelSite,
} from "./format";

test.each([
  [0, "S$ 0.00"],
  [5, "S$ 0.05"],
  [1250, "S$ 12.50"],
  [123_456_789, "S$ 1,234,567.89"],
])("%i cents is %s", (cents, text) => {
  expect(formatSgd(cents)).toBe(text);
});

test("dates and times are Singapore's, wherever the server is", () => {
  // Just past midnight on Saturday 26 December in Singapore
  const at = "2026-12-25T16:05:00Z";
  expect(formatDateTime(at)).toBe("Sat 26 Dec, 00:05");
  expect(formatDay(at)).toBe("Sat 26 Dec");
  expect(formatDate(at)).toBe("26 Dec 2026");
});

test("a date without a time stays on its day", () => {
  expect(formatDay("2026-12-08")).toBe("Tue 8 Dec");
  expect(formatMonth("2027-01")).toBe("January 2027");
});

test.each([
  [0, "0 min"],
  [45, "45 min"],
  [60, "1 h"],
  [200, "3 h 20 min"],
  [1500, "25 h"],
])("%i minutes is %s", (minutes, text) => {
  expect(formatMinutes(minutes)).toBe(text);
});

test.each([
  [999, "999 B"],
  [1000, "1 KB"],
  [340_400, "340 KB"],
  [999_499, "999 KB"],
  [999_500, "1.0 MB"],
  [999_999, "1.0 MB"],
  [2_400_000, "2.4 MB"],
])("%i bytes is %s", (bytes, text) => {
  expect(formatBytes(bytes)).toBe(text);
});

test("sizes and distances", () => {
  expect(formatDimensions([82, 64, 96])).toBe("82 × 64 × 96 mm");
  expect(formatKm(1.94)).toBe("1.9 km");
  expect(formatKm(3)).toBe("3.0 km");
});

test("the site a model link is from", () => {
  expect(modelSite("https://www.printables.com/model/3161")).toBe("Printables");
  expect(modelSite("https://example.com/model/3161")).toBe("the model site");
  expect(modelSite("not a link")).toBe("the model site");
});

test("a Maker reads who ended a job, and why", () => {
  const customer = {
    id: "user_1",
    name: "Mei L.",
    initials: "ML",
    firstName: "Mei",
    area: "Bedok",
    distanceKm: 2,
    ordersCount: 1,
  };
  const title = (cause?: ReleaseCause) =>
    jobEnding({
      customer,
      release: cause && { reason: "", at: "2026-12-26T04:00:00Z", cause },
    }).title;
  expect(title()).toBe("Mei cancelled this order");
  expect(title("makerReleased")).toBe("You released this order");
  expect(title("priceDeclined")).toBe("Mei declined your price");
  expect(title("notPaid")).toBe("Mei didn't pay in 24 hours");
  expect(title("fromANewerServer" as ReleaseCause)).toBe("This order ended");
});
