import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { confirmCollected } from "./customer-orders";
import { acceptRequest } from "./requests";
import {
  addOrder,
  addPeople,
  CUSTOMER,
  MAKER,
  OTHER_MAKER,
  removeAll,
} from "./test-order";

const signedIn = vi.hoisted(() => ({ id: "" }));

vi.mock("@web/lib/payments", () => ({}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("../session", () => ({ signedInUser: async () => signedIn }));

beforeEach(addPeople);
afterEach(removeAll);

test("messages say Maker, not owner", async () => {
  signedIn.id = CUSTOMER;
  const ready = await addOrder({ makerUserId: MAKER, status: "ready" });
  expect(await confirmCollected(ready)).toMatchObject({
    error: "The Maker hasn't handed this over yet.",
  });

  signedIn.id = MAKER;
  const taken = await addOrder({
    makerUserId: OTHER_MAKER,
    status: "accepted",
  });
  expect(
    await acceptRequest(taken, "2026-12-30", { totalCents: 1000 }),
  ).toMatchObject({
    code: "taken",
    error: "Another Maker accepted this first.",
  });
});
