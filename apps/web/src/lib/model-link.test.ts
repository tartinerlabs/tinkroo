import { expect, test } from "vitest";
import { linkedModel, parseModelLink } from "./model-link";

const benchy = {
  id: "printables:3161",
  site: "Printables",
  url: "https://www.printables.com/model/3161",
  suggestedName: "3d benchy",
};

test.each([
  "https://www.printables.com/model/3161-3d-benchy",
  "https://printables.com/model/3161-3d-benchy?utm_source=share#comments",
  "https://www.printables.com/cs/model/3161-3d-benchy/files",
  "https://www.prusaprinters.org/prints/3161-3d-benchy",
  "http://WWW.PRINTABLES.COM/model/3161-3d-benchy",
  "www.printables.com/model/3161-3d-benchy",
  "printables.com/model/3161-3d-benchy",
  "Check out this model (https://www.printables.com/model/3161-3d-benchy).",
])("the same Printables model from %s", (text) => {
  expect(parseModelLink(text)).toEqual(benchy);
});

test.each([
  "https://makerworld.com/en/models/3758988-spiral-hammer#profileId-4187",
  "https://www.makerworld.com/zh/models/3758988-spiral-hammer?from=search",
  "https://makerworld.com/models/3758988-spiral-hammer",
])("the same MakerWorld model from %s", (text) => {
  expect(parseModelLink(text)).toEqual({
    id: "makerworld:3758988",
    site: "MakerWorld",
    url: "https://makerworld.com/en/models/3758988",
    suggestedName: "Spiral hammer",
  });
});

test.each([
  "https://www.thingiverse.com/thing:763622",
  "https://thingiverse.com/thing:763622/files",
])("the same Thingiverse model from %s, with no name to suggest", (text) => {
  expect(parseModelLink(text)).toEqual({
    id: "thingiverse:763622",
    site: "Thingiverse",
    url: "https://www.thingiverse.com/thing:763622",
    suggestedName: "",
  });
});

test("a name is readable even when its link is badly encoded", () => {
  const name = (slug: string) =>
    parseModelLink(`https://www.printables.com/model/1-${slug}`)?.suggestedName;
  expect(name("caf%C3%A9_sign")).toBe("Café sign");
  expect(name("50%-scale")).toBe("50% scale");
});

test.each([
  "",
  "a blue vase",
  "https://example.com/model/3161-3d-benchy",
  "https://printables.com.example.com/model/3161-3d-benchy",
  "https://notprintables.com/model/3161-3d-benchy",
  "https://example.com/?next=https://www.printables.com/model/3161",
  "https://www.printables.com/@designer",
  "https://makerworld.com/en/collections/3758988-tools",
  "https://www.thingiverse.com/thing:763622abc",
])("no model in %j", (text) => {
  expect(parseModelLink(text)).toBeNull();
});

test("a saved link keeps the customer's own name for it", () => {
  const link = parseModelLink(
    "https://www.printables.com/model/3161-3d-benchy",
  );
  expect(link && linkedModel(link, "Bath boat")).toMatchObject({
    id: "printables:3161",
    name: "Bath boat",
    source: "Printables",
    url: "https://www.printables.com/model/3161",
  });
});
