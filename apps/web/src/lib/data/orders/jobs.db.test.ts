import { db } from "@web/db";
import { orderLines, orderReleases } from "@web/db/schema/orders";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getJob } from "./jobs";
import {
  addOrder,
  addPeople,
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

test("a Maker who released a job doesn't see the next Maker's progress", async () => {
  const at = new Date();
  const id = await addOrder({
    makerUserId: OTHER_MAKER,
    status: "collected",
    acceptedAt: at,
    readyOn: "2026-12-30",
    handedOverAt: at,
    collectedAt: at,
    cancelledAt: at,
  });
  await db.update(orderLines).set({ printedAt: at });
  await db
    .insert(orderReleases)
    .values({ orderId: id, makerUserId: MAKER, reason: "Printer broke" });

  signedIn.id = MAKER;
  expect(await getJob(id)).toMatchObject({
    status: "released",
    printedLineIds: [],
    readyOn: "",
    handedOverAt: undefined,
    collectedAt: undefined,
    cancelledAt: undefined,
  });

  signedIn.id = OTHER_MAKER;
  const job = await getJob(id);
  expect(job).toMatchObject({
    status: "collected",
    readyOn: "2026-12-30",
    handedOverAt: at.toISOString(),
    collectedAt: at.toISOString(),
    cancelledAt: at.toISOString(),
  });
  expect(job?.printedLineIds).toHaveLength(1);
});
