import { db } from "@web/db";
import { orderLines } from "@web/db/schema/orders";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { saveFilament } from "../maker/setup";
import { sendChatMessage, sendOrderMessage } from "./chat";
import { markReady, releaseJob } from "./jobs";
import { declineRequest } from "./requests";
import { addOrder, addPeople, CUSTOMER, MAKER, removeAll } from "./test-order";

const signedIn = vi.hoisted(() => ({ id: "" }));

vi.mock("@web/lib/payments", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@web/lib/payments")>()),
  cancelOpenPayments: vi.fn(),
  settleRefunds: vi.fn(),
}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("../session", () => ({ signedInUser: async () => signedIn }));

beforeEach(addPeople);
afterEach(removeAll);

const job = {
  makerUserId: MAKER,
  acceptedAt: new Date(),
  quoteTotalCents: 1000,
};

const tooLong = (error: string) => ({
  ok: false,
  code: "invalid_input",
  error,
});

test("chat messages stop at 2000 characters, both ways", async () => {
  const id = await addOrder({ ...job, status: "accepted" });
  const error = tooLong("Keep the message to 2000 characters.");
  signedIn.id = CUSTOMER;
  expect(await sendOrderMessage(id, "a".repeat(2001))).toEqual(error);
  expect(await sendOrderMessage(id, `${"a".repeat(2000)}\n`)).toMatchObject({
    ok: true,
  });
  signedIn.id = MAKER;
  expect(await sendChatMessage(id, "a".repeat(2001))).toEqual(error);
  expect(await sendChatMessage(id, "a".repeat(2000))).toMatchObject({
    ok: true,
  });
});

test("reasons stop at 300 characters", async () => {
  const error = tooLong("Keep the reason to 300 characters.");
  signedIn.id = MAKER;
  const accepted = await addOrder({ ...job, status: "accepted" });
  expect(await releaseJob(accepted, "a".repeat(301))).toEqual(error);
  expect(await releaseJob(accepted, "a".repeat(300))).toMatchObject({
    ok: true,
  });
  const request = await addOrder();
  expect(await declineRequest(request, "a".repeat(301))).toEqual(error);
  expect(await declineRequest(request)).toMatchObject({ ok: true });
});

test("a pickup time stops at 100 characters when marking ready", async () => {
  const id = await addOrder({ ...job, status: "printing" });
  await db.update(orderLines).set({ printedAt: new Date() });
  signedIn.id = MAKER;
  expect(await markReady(id, "a".repeat(101))).toEqual(
    tooLong("Keep the pickup time under 100 characters."),
  );
  expect(await markReady(id, "Sun, 27 Dec, 6–9 pm")).toMatchObject({
    ok: true,
  });
});

test("filament is saved only with whole spools", async () => {
  signedIn.id = MAKER;
  const save = (spools?: number) =>
    saveFilament([{ material: "petg", colourIds: ["black"], spools }]);
  expect(await save(Number.NaN)).toEqual(
    tooLong("Enter the spools as a whole number."),
  );
  // Nothing was switched off by the refused save
  expect(
    (await db.query.makerStock.findMany({ where: { makerUserId: MAKER } })).map(
      (s) => [s.material, s.colourIds],
    ),
  ).toEqual([["pla", ["black"]]]);
  expect(await save()).toMatchObject({ ok: true });
  expect(await save(2)).toMatchObject({ ok: true });
});
