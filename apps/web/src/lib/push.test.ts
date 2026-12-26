import { expect, test, vi } from "vitest";
import { isQuietAt, wantsAlert, webPath } from "./push";

vi.mock("@web/db", () => ({ db: {} }));

/** A time on 26 December 2026 in Singapore. */
const at = (time: string) => new Date(`2026-12-26T${time}:00+08:00`);

test.each([
  ["21:59", false],
  ["22:00", true],
  ["00:00", true],
  ["07:59", true],
  ["08:00", false],
  ["12:00", false],
])("quiet from 10 pm to 8 am: %s is %s", (time, isQuiet) => {
  const settings = { quietHours: true, quietFrom: 22, quietUntil: 8 };
  expect(isQuietAt(settings, at(time))).toBe(isQuiet);
});

test.each([
  ["12:59", false],
  ["13:00", true],
  ["14:59", true],
  ["15:00", false],
  ["23:00", false],
])("quiet from 1 pm to 3 pm: %s is %s", (time, isQuiet) => {
  const settings = { quietHours: true, quietFrom: 13, quietUntil: 15 };
  expect(isQuietAt(settings, at(time))).toBe(isQuiet);
});

test("nothing is quiet when quiet hours are off or were never set", () => {
  const settings = { quietHours: false, quietFrom: 22, quietUntil: 8 };
  expect(isQuietAt(settings, at("23:00"))).toBe(false);
  expect(isQuietAt(undefined, at("23:00"))).toBe(false);
});

test("alerts arrive everywhere until someone turns one off", () => {
  expect(wantsAlert(undefined, "accepted", "phone")).toBe(true);
  expect(wantsAlert(undefined, "accepted", "email")).toBe(true);
  const alerts = { accepted: { email: false } };
  expect(wantsAlert(alerts, "accepted", "email")).toBe(false);
  expect(wantsAlert(alerts, "accepted", "phone")).toBe(true);
  expect(wantsAlert(alerts, "ready", "email")).toBe(true);
});

test("chat messages never go out by email", () => {
  expect(wantsAlert(undefined, "makerMessage", "email")).toBe(false);
  expect(
    wantsAlert(
      { customerMessage: { email: true } },
      "customerMessage",
      "email",
    ),
  ).toBe(false);
  expect(wantsAlert(undefined, "makerMessage", "phone")).toBe(true);
});

test.each([
  ["/orders/TK-1041", "/dashboard/orders/TK-1041"],
  ["/orders/chat/TK-1041", "/dashboard/orders/TK-1041/chat"],
  ["/jobs/TK-1041", "/maker/jobs/TK-1041"],
  ["/jobs/chat/TK-1041", "/maker/jobs/TK-1041/chat"],
  ["/jobs/request/TK-1041", "/maker/requests/TK-1041"],
])("the app screen %s is %s on the web", (app, web) => {
  expect(webPath(app)).toBe(web);
});
