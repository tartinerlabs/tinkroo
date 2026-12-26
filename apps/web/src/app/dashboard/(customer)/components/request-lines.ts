import type { NewRequestLine } from "@web/lib/data/types";
import type { CartLine } from "./customer-store";

/** The cart as the API takes it: size and estimates only when known. */
export const toRequestLines = (lines: CartLine[]): NewRequestLine[] =>
  lines.map(({ model, ...line }) => ({
    name: model.name,
    material: line.material,
    colourId: line.colourId,
    quantity: line.qty,
    sizeMm: model.sizeMm,
    gramsEach: model.gramsEach,
    minutesEach: model.minutesEach,
    file: line.file,
    sourceUrl: model.url,
    note: line.note,
  }));
