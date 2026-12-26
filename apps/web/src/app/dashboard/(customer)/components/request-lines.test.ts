import { expect, test } from "vitest";
import { toRequestLines } from "./request-lines";

test("sends only what the API takes from a cart line", () => {
  const file = { key: "k", name: "hook.stl", sizeBytes: 1 };
  expect(
    toRequestLines([
      {
        modelId: "m1",
        model: {
          id: "m1",
          name: "Hook",
          source: "Printables",
          url: "https://www.printables.com/model/1",
          hex: "#ffffff",
          fileCount: 1,
        },
        material: "pla",
        colourId: "white",
        qty: 2,
        note: "Matte",
        file,
      },
    ]),
  ).toEqual([
    {
      name: "Hook",
      material: "pla",
      colourId: "white",
      quantity: 2,
      file,
      sourceUrl: "https://www.printables.com/model/1",
      note: "Matte",
    },
  ]);
});
