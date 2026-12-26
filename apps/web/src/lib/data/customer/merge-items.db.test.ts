import "@web/test/edges";
import { addCustomer, startAgain } from "@web/test/fixtures";
import { as } from "@web/test/session";
import { together } from "@web/test/together";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import type { LocalCustomerItems } from "../types";
import { getCustomerItems, mergeCustomerItems, setCartQuantity } from "./items";

const model = (n: number) => ({
  id: `printables:${n}`,
  name: `Hook ${n}`,
  source: "Printables",
  url: `https://www.printables.com/model/${n}`,
  hex: "#1d1e22",
});

/** What a phone kept before its owner logged in. */
const onDevice: LocalCustomerItems = {
  saved: [1, 2, 3].map((n) => ({
    ...model(n),
    savedAt: `2026-12-0${n}T04:00:00.000Z`,
  })),
  cart: [2, 3, 4].map((n) => ({
    model: model(n),
    material: "pla",
    colourId: "black",
    quantity: n,
    note: "No supports",
  })),
  postalCode: "560123",
};

let customerId: string;

beforeEach(async () => {
  await startAgain();
  customerId = await addCustomer();
});
afterAll(startAgain);

const merge = (items = onDevice) =>
  as(customerId, () => mergeCustomerItems(items));
const read = () => as(customerId, getCustomerItems);

async function expectMergedOnce() {
  const { saved, cart, pickup } = await read();
  expect(saved.map((item) => item.id)).toEqual([
    "printables:3",
    "printables:2",
    "printables:1",
  ]);
  expect(
    cart
      .map((line) => [line.model.id, line.quantity, line.note])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  ).toEqual([
    ["printables:2", 2, "No supports"],
    ["printables:3", 3, "No supports"],
    ["printables:4", 4, "No supports"],
  ]);
  expect(pickup?.postalCode).toBe("560123");
}

describe("merging the same cart again adds nothing", () => {
  test("one after the other", async () => {
    expect(await merge()).toMatchObject({ ok: true });
    await expectMergedOnce();
    const before = await read();
    expect(await merge()).toMatchObject({ ok: true });
    expect(await read()).toEqual(before);
  });

  test("with two at the same time", async () => {
    // Both have added their items before either is done
    const results = await together({ table: "users", id: customerId }, [
      () => merge(),
      () => merge(),
    ]);
    expect(results.map((result) => result.ok)).toEqual([true, true]);
    await expectMergedOnce();
  });

  test("with many at the same time, many times", async () => {
    for (let run = 0; run < 10; run++) {
      customerId = await addCustomer();
      const results = await Promise.all([1, 2, 3, 4].map(() => merge()));
      expect(results.every((result) => result.ok)).toBe(true);
      await expectMergedOnce();
    }
  });

  test("with two devices sending the same models in a different order", async () => {
    const cart = Array.from({ length: 60 }, (_, n) => ({
      ...onDevice.cart[0],
      model: model(n),
    }));
    for (let run = 0; run < 15; run++) {
      customerId = await addCustomer();
      const results = await Promise.all([
        merge({ saved: [], cart }),
        merge({ saved: [], cart: cart.toReversed() }),
      ]);
      expect(results.every((result) => result.ok)).toBe(true);
      expect((await read()).cart).toHaveLength(60);
    }
  });

  test("and the account's own changes stay", async () => {
    await merge();
    await as(customerId, () => setCartQuantity("printables:2", 9));
    await merge();
    const { cart } = await read();
    expect(cart).toHaveLength(3);
    expect(
      cart.find((line) => line.model.id === "printables:2")?.quantity,
    ).toBe(9);
  });

  test("with the same model twice in one cart", async () => {
    await merge({ ...onDevice, cart: [...onDevice.cart, ...onDevice.cart] });
    await expectMergedOnce();
  });
});
