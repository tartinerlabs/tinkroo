import { beforeEach, expect, test, vi } from "vitest";
import { readStopLink, type StopLink, stopLinkFor } from "./email-stop";

beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_SECRET", "stop-link-test-secret");
  return () => vi.unstubAllEnvs();
});

/** What the page or the mail app reads from a link we sent. */
function read(href: string): StopLink {
  const { searchParams } = new URL(href, "https://tinkroo.com");
  return {
    user: searchParams.get("user"),
    kind: searchParams.get("kind"),
    signature: searchParams.get("signature"),
  };
}

const sent = () => read(stopLinkFor("/email/stop", "user_1", "newRequest"));

test("a link we sent stops that kind of email for that person", () => {
  expect(readStopLink(sent())).toEqual({
    userId: "user_1",
    kind: "newRequest",
  });
});

test("the one-click link for mail apps works the same way", () => {
  const href = stopLinkFor("/api/email/stop", "a+b/c&d=é", "ready");
  expect(href).toMatch(/^\/api\/email\/stop\?/);
  expect(readStopLink(read(href))).toEqual({
    userId: "a+b/c&d=é",
    kind: "ready",
  });
});

test("links already in people's inboxes keep working", () => {
  // Made with openssl: HMAC-SHA256 of "email-stop:newRequest:user_1"
  const signature = "68L7ez5EiLUHOhY6Tw1naZ5yk0JigBX8-2Ih15s4C8U";
  expect(sent().signature).toBe(signature);
});

test("a link can't be changed to another person or another kind", () => {
  expect(readStopLink({ ...sent(), user: "user_2" })).toBeNull();
  expect(readStopLink({ ...sent(), kind: "ready" })).toBeNull();
});

test("a wrong, cut or missing signature is refused", () => {
  const { signature } = sent();
  const other = `X${signature?.slice(1)}`;
  // As many characters as ours, but more bytes
  const accented = `é${signature?.slice(1)}`;
  for (const wrong of [other, accented, signature?.slice(0, -1), "", null])
    expect(readStopLink({ ...sent(), signature: wrong ?? null })).toBeNull();
});

test("a link signed with another secret is refused", () => {
  const link = sent();
  vi.stubEnv("BETTER_AUTH_SECRET", "another-secret");
  expect(readStopLink(link)).toBeNull();
});

test("a link without a person, or for a kind we don't email, is refused", () => {
  expect(readStopLink({ ...sent(), user: null })).toBeNull();
  for (const kind of [null, "makerMessage", "toString", "everything"])
    expect(readStopLink({ ...sent(), kind })).toBeNull();
});

test("chat messages can't be stopped by link, even with a true signature", () => {
  // Made with openssl: HMAC-SHA256 of "email-stop:makerMessage:user_1"
  const signature = "33tJ-KoNEWHotkR29rw386uSVNwGTM2yRPl4h5--W8M";
  const link = { user: "user_1", kind: "makerMessage", signature };
  expect(readStopLink(link)).toBeNull();
});
