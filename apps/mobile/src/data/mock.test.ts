import { colourOf } from "@mobile/data/mock";
import { expect, test } from "vitest";

test("names a line's own colour, never another one", () => {
  expect(colourOf("black").name).toBe("Black");
  expect(colourOf("purple").name).toBe("Another colour");
});
