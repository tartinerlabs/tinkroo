import { db } from "@web/db";
import { orderLines } from "@web/db/schema/orders";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { NewRequestLine } from "../types";
import { listNearbyMakers, sendRequest } from "./send";
import { addPeople, CUSTOMER, MAKER, removeAll } from "./test-order";

vi.mock("@web/lib/geocode", () => ({
  locatePostalCode: async () => ({ latitude: 1.3, longitude: 103.9 }),
  distanceKm: () => 1,
}));
vi.mock("@web/lib/push", () => ({ notify: vi.fn() }));
vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("../model-files", () => ({
  uploadedFile: async (_: string, file: unknown) => file,
}));
vi.mock("../session", () => ({ signedInUser: async () => ({ id: CUSTOMER }) }));

beforeEach(addPeople);
afterEach(removeAll);

const line: NewRequestLine = {
  name: "Cable clip",
  material: "pla",
  colourId: "black",
  quantity: 20,
  sizeMm: [118, 64, 40],
  sourceUrl: "https://www.printables.com/model/3161",
  file: { key: "clip.stl", name: "clip.stl", sizeBytes: 100 },
};

const send = (change: Partial<NewRequestLine>) =>
  sendRequest({
    lines: [line, { ...line, ...change }],
    ownerIds: [MAKER],
    postalCode: "460001",
  });

test.each<[string, Partial<NewRequestLine>]>([
  ["a full line", {}],
  [
    "a file that couldn't be measured",
    { sizeMm: undefined, sourceUrl: undefined },
  ],
  ["a link without a size", { sizeMm: undefined }],
])("sends %s", async (_, change) => {
  expect(await send(change)).toMatchObject({ ok: true });
  expect(await db.select().from(orderLines)).toHaveLength(2);
});

test.each<[string, Partial<NewRequestLine>, string]>([
  ["no pieces", { quantity: 0 }, "Choose 1 to 20 of each model."],
  ["fewer than none", { quantity: -5 }, "Choose 1 to 20 of each model."],
  ["too many", { quantity: 21 }, "Choose 1 to 20 of each model."],
  ["part of a piece", { quantity: 1.5 }, "Choose 1 to 20 of each model."],
  [
    "another site's link",
    { sourceUrl: "https://example.com/model/1" },
    "Use a link from Printables, MakerWorld or Thingiverse.",
  ],
  [
    "a script for a link",
    { sourceUrl: "javascript:alert(1)//www.printables.com/" },
    "Use a link from Printables, MakerWorld or Thingiverse.",
  ],
  ["no size", { sizeMm: [118, 0, 40] }, "This model's size isn't right."],
  [
    "an endless size",
    { sizeMm: [118, Number.POSITIVE_INFINITY, 40] },
    "This model's size isn't right.",
  ],
  ["no name", { name: "  " }, "Give the model a name."],
  [
    "a material we don't have",
    { material: "gold" as "pla" },
    "Pick one of the materials on offer.",
  ],
  [
    "a colour we don't have",
    { colourId: "constructor" },
    "Pick one of the colours on offer.",
  ],
  [
    "a long note",
    { note: "a".repeat(301) },
    "Keep the note to 300 characters.",
  ],
])("refuses %s", async (_, change, error) => {
  expect(await send(change)).toMatchObject({
    ok: false,
    code: "invalid_input",
    error,
  });
  expect(await db.select().from(orderLines)).toHaveLength(0);
});

test("only a 6-digit postal code is looked up", async () => {
  const nearby = (postalCode: string) =>
    listNearbyMakers({ lines: [line], postalCode });
  expect((await nearby("460001"))?.eligible.map((m) => m.id)).toContain(MAKER);
  expect(await nearby("anything else")).toBeNull();
});

test("a Maker has no map position while it isn't known", async () => {
  const nearby = await listNearbyMakers({
    lines: [line],
    postalCode: "460001",
  });
  expect(nearby?.eligible[0].areaCenter).toBeUndefined();
});
