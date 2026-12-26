import { db } from "@web/db";
import { customerSavedModels } from "@web/db/schema/customers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { addPeople, CUSTOMER, removeAll } from "../orders/test-order";
import { saveModel } from "./items";

vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("../session", () => ({ signedInUser: async () => ({ id: CUSTOMER }) }));

beforeEach(addPeople);
afterEach(removeAll);

const model = {
  id: "printables:3161",
  name: "3d benchy",
  source: "Printables",
  url: "https://www.printables.com/model/3161",
  hex: "#d4d4d8",
};

test("a model's link and photo key have a longest length", async () => {
  expect(
    await saveModel({ ...model, url: model.url.padEnd(2001, "1") }),
  ).toMatchObject({ ok: false, code: "invalid_input" });
  const photoKey = `customers/${CUSTOMER}/saved/`.padEnd(501, "a");
  expect(await saveModel({ ...model, photoKey })).toMatchObject({ ok: true });
  expect(await db.select().from(customerSavedModels)).toMatchObject([
    { url: model.url, imageKey: null },
  ]);
});
