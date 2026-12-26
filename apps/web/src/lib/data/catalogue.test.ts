import { expect, test } from "vitest";
import * as catalogue from "./mock-store";
import { MATERIAL_IDS, PRINTER_BRANDS } from "./types";

test("every postal sector is in a listed area, and every area has one", () => {
  expect(catalogue.AREAS).toHaveLength(28);
  expect(new Set(Object.values(catalogue.POSTAL_SECTOR_AREA))).toEqual(
    new Set(catalogue.AREAS),
  );
});

// A sample across the 28 postal districts; 81 and 82 are out of sequence
test.each([
  ["01", "Raffles Place"],
  ["09", "Telok Blangah"],
  ["14", "Queenstown"],
  ["31", "Toa Payoh"],
  ["52", "Tampines"],
  ["68", "Bukit Panjang"],
  ["75", "Yishun"],
  ["77", "Upper Thomson"],
  ["80", "Seletar"],
  ["81", "Changi"],
  ["82", "Hougang"],
])("postal codes starting %s are in %s", (sector, area) => {
  expect(catalogue.POSTAL_SECTOR_AREA[sector]).toBe(area);
});

test("no area for sectors Singapore doesn't use", () => {
  for (const sector of ["00", "74", "83", "99"])
    expect(catalogue.POSTAL_SECTOR_AREA[sector]).toBeUndefined();
});

test("every material an order can hold is listed once", () => {
  expect(catalogue.MATERIALS.map((m) => m.id).sort()).toEqual(
    [...MATERIAL_IDS].sort(),
  );
});

test("every colour is filed under its own id", () => {
  for (const [id, colour] of Object.entries(catalogue.COLOURS))
    expect(colour.id).toBe(id);
});

test("every printer is from a brand Makers can choose, and listed once", () => {
  for (const { brand } of catalogue.PRINTER_MODELS)
    expect(PRINTER_BRANDS).toContain(brand);
  const names = catalogue.PRINTER_MODELS.map((p) => p.name);
  expect(new Set(names).size).toBe(names.length);
});
