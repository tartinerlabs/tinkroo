/**
 * Fixed lists (materials, colours, printer models, areas, the service fee)
 * and the row shapes the data layer builds from Postgres for its views.
 * The sample orders and people were removed when orders moved to Postgres.
 */

import { formatSgd } from "@web/lib/format";
import type {
  Colour,
  MakerEstimate,
  MakerPrices,
  MakerProfile,
  Material,
  MaterialId,
  OrderEvent,
  OrderReport,
  OrderStatus,
  Payment,
  Printer,
  PrinterModel,
  Quote,
  RatingTag,
  TravelRange,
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

export type UserRow = {
  id: string;
  firstName: string;
  lastInitial: string;
  initials: string;
  area: string;
  postalCode: string;
};

export type PrinterRow = Printer;

/** Owner capability on a user account. Setup fields stay unset until onboarding fills them. */
export type OwnerRow = {
  userId: string;
  area?: string;
  postalCode?: string;
  /** The declaration form. Unset until the profile step is saved. */
  profile?: MakerProfile;
  /** Empty until the printers step adds one. */
  printers: PrinterRow[];
  /** When the owner capability was added (ISO date). */
  makerSince: string;
  printsDone: number;
  acceptingJobs: boolean;
  /** New-request emails. Browser notifications are per browser, not stored here. */
  emailAlerts: boolean;
  stock: { material: MaterialId; spools: number; colourIds: string[] }[];
  /** Unset until the maker saves the prices step. */
  prices?: MakerPrices;
  /** Planning area anchor plus a fixed offset, for the customer's map. Never an address. */
  areaCenter?: { latitude: number; longitude: number };
};

export type LineRow = {
  id: string;
  name: string;
  material: MaterialId;
  colourId: string;
  quantity: number;
  /** Unset for models sent as a link: the maker checks them from the link. */
  sizeMm?: [number, number, number];
  gramsEach?: number;
  minutesEach?: number;
  /** Link to the model page, when the model came from one. */
  sourceUrl?: string;
  files: {
    id?: string;
    name: string;
    sizeBytes: number;
    storageKey?: string;
  }[];
  note?: string;
};

export type CandidateRow = {
  ownerId: string;
  state: "waiting" | "declined" | "accepted" | "cleared" | "expired";
  /** Distance between the customer and this owner. */
  distanceKm: number;
  /** Optional reason given when declining. */
  note?: string;
  /** The owner dismissed the "accepted by someone else" card. */
  dismissed?: boolean;
  /** The estimate the customer saw for this owner when the round was sent. */
  estimate?: MakerEstimate;
};

export type OrderRow = {
  id: string;
  customerId: string;
  /** The accepted owner, while there is one. */
  ownerId?: string;
  title: string;
  lines: LineRow[];
  pickupArea: string;
  travel: TravelRange;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  events: OrderEvent[];
  round: number;
  /** Owners the current round was sent to. */
  candidates: CandidateRow[];
  /** Owners asked or released in earlier rounds, never asked again. */
  askedBefore: string[];
  /** Km to each owner ever asked, by owner id. */
  distances?: Record<string, number>;
  sentAt?: string;
  expiresAt?: string;
  acceptedAt?: string;
  /** ISO date the owner said it will be ready. */
  readyOn?: string;
  /** The accepted owner's total. Cleared on release. */
  quote?: Quote;
  /** Cleared on release (refunded). */
  payment?: Payment;
  report?: OrderReport;
  printingAt?: string;
  readyAt?: string;
  pickupWindow?: string;
  /** Server only. Never sent to the owner. */
  collectionCode?: string;
  handedOverAt?: string;
  collectedAt?: string;
  printedLineIds: string[];
  /** Each release keeps that owner's own step times, since the row's are reset. */
  releases: {
    ownerId: string;
    reason: string;
    at: string;
    acceptedAt?: string;
    printingAt?: string;
    /** The customer declined the price. */
    byCustomer?: boolean;
  }[];
  cancelledAt?: string;
  /** The customer's rating of the accepted owner, once collected. */
  rating?: {
    stars: number;
    tags: RatingTag[];
    comment?: string;
    at: string;
  };
};

export type ChatMessageRow = {
  id: string;
  /** A user id, or "system". */
  authorId: string;
  text?: string;
  photo?: string;
  at: string;
};

/** One chat per order and owner: only the customer and that owner see it. */
export type ChatRow = {
  orderId: string;
  ownerId: string;
  messages: ChatMessageRow[];
  ownerLastReadAt?: string;
  customerLastReadAt?: string;
  /** When the chat turned read-only (release or cancel). */
  closedAt?: string;
  disputeOpen: boolean;
  deletedOn?: string;
};

/** Prints longer than this, per piece, add the maker's long-print rate. */
const LONG_PRINT_MINUTES = 10 * 60;

/**
 * A maker's estimate for an order from their own rates and the measured
 * grams and minutes of each piece. Unset when a line isn't measured or the
 * maker has no per-gram rate for its material. Multi-colour, urgent and bulk
 * prices aren't counted yet.
 */
export function makerEstimate(
  prices: MakerPrices,
  lines: Pick<LineRow, "material" | "quantity" | "gramsEach" | "minutesEach">[],
): MakerEstimate | undefined {
  const grams = new Map<MaterialId, number>();
  let longPrintHours = 0;
  for (const line of lines) {
    if (line.gramsEach === undefined || line.minutesEach === undefined)
      return undefined;
    if (prices.perGramCents[line.material] === undefined) return undefined;
    grams.set(
      line.material,
      (grams.get(line.material) ?? 0) + line.gramsEach * line.quantity,
    );
    if (line.minutesEach > LONG_PRINT_MINUTES)
      longPrintHours += Math.ceil(line.minutesEach / 60) * line.quantity;
  }
  const breakdown: MakerEstimate["breakdown"] = [];
  for (const [material, g] of grams) {
    const rate = prices.perGramCents[material] ?? 0;
    const name = MATERIALS.find((m) => m.id === material)?.name ?? material;
    breakdown.push({
      label: `${name}, ${Math.round(g)} g at ${formatSgd(rate)} a gram`,
      cents: Math.round(g * rate),
    });
  }
  if (prices.setupFeeCents > 0)
    breakdown.push({ label: "Setup fee", cents: prices.setupFeeCents });
  if (longPrintHours > 0 && prices.longPrintPerHourCents > 0)
    breakdown.push({
      label: "Prints over 10 hours",
      cents: longPrintHours * prices.longPrintPerHourCents,
    });
  const sum = breakdown.reduce((total, b) => total + b.cents, 0);
  if (sum < prices.minOrderCents)
    breakdown.push({
      label: "Minimum order",
      cents: prices.minOrderCents - sum,
    });
  const cents = Math.round(Math.max(sum, prices.minOrderCents) / 10) * 10;
  return {
    cents,
    // In whole cents, so 1.15 × an exact dollar amount doesn't round up a dollar
    lowCents: Math.floor((cents * 85) / 10_000) * 100,
    highCents: Math.ceil((cents * 115) / 10_000) * 100,
    breakdown,
  };
}

/** Tinkroo's fee on every paid order, in cents, paid by the customer. */
export const SERVICE_FEE_CENTS = 50;

/**
 * Tinkroo's commission on the Maker's total, in percent, taken from the
 * Maker's share. With the service fee it covers Stripe's fees, which Tinkroo
 * pays on every destination charge.
 */
export const MAKER_COMMISSION_PERCENT = 5;
