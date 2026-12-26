import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@web/lib/payouts", () => ({}));
vi.mock("../session", () => ({}));
vi.mock("./record", () => ({}));

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllEnvs());

test.each([
  ["production", "tinkroo://payouts", true],
  ["production", "tinkroo-preview://payouts", true],
  ["production", "tinkroo-dev://payouts", true],
  ["production", "exp://192.0.2.1:8081/--/payouts", false],
  ["production", "https://example.com", false],
  ["development", "exp://192.0.2.1:8081/--/payouts", true],
])("in %s, going back to %s is allowed: %s", async (env, url, isAllowed) => {
  vi.stubEnv("NODE_ENV", env);
  const { appReturnUrl } = await import("./payouts-link");
  expect(appReturnUrl(url)).toBe(isAllowed ? url : null);
});
