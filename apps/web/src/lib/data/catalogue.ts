// Materials, colours, printers and areas. The app bundles this file, so no server imports.

import type {
  Colour,
  Material,
  Printer,
  PrinterModel,
  PrinterTechnology,
} from "./types";

export const MATERIALS: Material[] = [
  {
    id: "pla",
    name: "PLA",
    tag: "Most popular",
    hint: "Rigid, indoor use.",
  },
  {
    id: "petg",
    name: "PETG",
    tag: "Tougher",
    hint: "Tougher, handles heat.",
  },
  {
    id: "tpu",
    name: "TPU",
    tag: "Flexible",
    hint: "Flexible and rubbery. Slow to print.",
  },
  {
    id: "abs",
    name: "ABS",
    tag: "Heat-proof",
    hint: "Strong and handles heat, like in a car.",
  },
  {
    id: "asa",
    name: "ASA",
    tag: "Outdoor",
    hint: "Like ABS, and holds up in sun and rain.",
  },
  {
    id: "pa-cf",
    name: "PA-CF",
    tag: "Extra strong",
    hint: "Nylon with carbon fibre. Very stiff, for tough parts.",
  },
];

export const COLOURS: Record<string, Colour> = {
  white: { id: "white", name: "White", hex: "#f4f4f1" },
  charcoal: { id: "charcoal", name: "Charcoal", hex: "#3a3d45" },
  grey: { id: "grey", name: "Grey", hex: "#9a9ea8" },
  sand: { id: "sand", name: "Sand", hex: "#d8c3a0" },
  blue: { id: "blue", name: "Deep blue", hex: "#2f4a8a" },
  black: { id: "black", name: "Black", hex: "#1d1e22" },
};

/** Printer models with their build volume (width × depth × height, mm), for setup. */
export const PRINTER_MODELS: PrinterModel[] = (
  [
    ["Bambu Lab", "A1", [256, 256, 256]],
    ["Bambu Lab", "A1 mini", [180, 180, 180]],
    ["Bambu Lab", "P1P", [256, 256, 256]],
    ["Bambu Lab", "P1S", [256, 256, 256]],
    ["Bambu Lab", "X1 Carbon", [256, 256, 256]],
    ["Creality", "Ender-3 V3 SE", [220, 220, 250]],
    ["Creality", "K1", [220, 220, 250]],
    ["Creality", "K1 Max", [300, 300, 300]],
    ["Elegoo", "Neptune 4 Pro", [225, 225, 265]],
    ["Anycubic", "Kobra 3", [250, 250, 260]],
    ["Prusa", "CORE One", [250, 220, 270]],
    ["Prusa", "CORE One+", [250, 220, 270]],
    ["Prusa", "MK4S", [250, 210, 220]],
    ["Prusa", "MINI+", [180, 180, 180]],
    ["Prusa", "XL", [360, 360, 360]],
  ] as const
).map(([brand, model, [w, d, h]]) => ({
  name: `${brand} ${model}`,
  brand,
  model,
  buildVolumeMm: [w, d, h],
}));

/** Printer name as customers see it; "Other" isn't a brand. */
export const printerName = (p: Pick<Printer, "brand" | "model">) =>
  p.brand === "Other" ? p.model : `${p.brand} ${p.model}`;

/** The sides of a printer's build volume, in the order they're kept. */
export const DIMENSIONS = ["Width", "Depth", "Height"] as const;

/** Plain words for each way of printing, with the usual name after. */
export const TECHNOLOGY_TITLE: Record<PrinterTechnology, string> = {
  FDM: "Filament (FDM)",
  SLA: "Resin, laser (SLA)",
  MSLA: "Resin, screen (MSLA)",
  SLS: "Powder (SLS)",
};

export const TECHNOLOGY_HINT: Record<PrinterTechnology, string> = {
  FDM: "Melts filament from a spool",
  SLA: "Cures liquid resin with a laser",
  MSLA: "Cures liquid resin with a screen",
  SLS: "Fuses powder with a laser",
};

/** A shorter name, for lists of printers. */
export const TECHNOLOGY_LABEL: Record<PrinterTechnology, string> = {
  FDM: "Filament",
  SLA: "Resin",
  MSLA: "Resin",
  SLS: "Powder",
};

export const AREAS = [
  "Raffles Place",
  "Tanjong Pagar",
  "Telok Blangah",
  "Pasir Panjang",
  "Queenstown",
  "Beach Road",
  "Bugis",
  "Little India",
  "Orchard",
  "Tanglin",
  "Novena",
  "Toa Payoh",
  "MacPherson",
  "Geylang",
  "Katong",
  "Bedok",
  "Changi",
  "Tampines",
  "Hougang",
  "Ang Mo Kio",
  "Upper Bukit Timah",
  "Jurong",
  "Bukit Panjang",
  "Lim Chu Kang",
  "Woodlands",
  "Yishun",
  "Upper Thomson",
  "Seletar",
];

/**
 * Area for the first two digits of a Singapore postal code: the 28 postal
 * districts, each named after one of its main places.
 */
export const POSTAL_SECTOR_AREA: Record<string, string> = {
  "01": "Raffles Place",
  "02": "Raffles Place",
  "03": "Raffles Place",
  "04": "Raffles Place",
  "05": "Raffles Place",
  "06": "Raffles Place",
  "07": "Tanjong Pagar",
  "08": "Tanjong Pagar",
  "09": "Telok Blangah",
  "10": "Telok Blangah",
  "11": "Pasir Panjang",
  "12": "Pasir Panjang",
  "13": "Pasir Panjang",
  "14": "Queenstown",
  "15": "Queenstown",
  "16": "Queenstown",
  "17": "Beach Road",
  "18": "Bugis",
  "19": "Bugis",
  "20": "Little India",
  "21": "Little India",
  "22": "Orchard",
  "23": "Orchard",
  "24": "Tanglin",
  "25": "Tanglin",
  "26": "Tanglin",
  "27": "Tanglin",
  "28": "Novena",
  "29": "Novena",
  "30": "Novena",
  "31": "Toa Payoh",
  "32": "Toa Payoh",
  "33": "Toa Payoh",
  "34": "MacPherson",
  "35": "MacPherson",
  "36": "MacPherson",
  "37": "MacPherson",
  "38": "Geylang",
  "39": "Geylang",
  "40": "Geylang",
  "41": "Geylang",
  "42": "Katong",
  "43": "Katong",
  "44": "Katong",
  "45": "Katong",
  "46": "Bedok",
  "47": "Bedok",
  "48": "Bedok",
  "49": "Changi",
  "50": "Changi",
  "81": "Changi",
  "51": "Tampines",
  "52": "Tampines",
  "53": "Hougang",
  "54": "Hougang",
  "55": "Hougang",
  "82": "Hougang",
  "56": "Ang Mo Kio",
  "57": "Ang Mo Kio",
  "58": "Upper Bukit Timah",
  "59": "Upper Bukit Timah",
  "60": "Jurong",
  "61": "Jurong",
  "62": "Jurong",
  "63": "Jurong",
  "64": "Jurong",
  "65": "Bukit Panjang",
  "66": "Bukit Panjang",
  "67": "Bukit Panjang",
  "68": "Bukit Panjang",
  "69": "Lim Chu Kang",
  "70": "Lim Chu Kang",
  "71": "Lim Chu Kang",
  "72": "Woodlands",
  "73": "Woodlands",
  "75": "Yishun",
  "76": "Yishun",
  "77": "Upper Thomson",
  "78": "Upper Thomson",
  "79": "Seletar",
  "80": "Seletar",
};
