import type {
  Colour,
  Order,
  Owner,
  RatingTag,
  SavedModel,
} from "@mobile/data/types";

// Sample data copied from the approved design canvas. Replace with API calls later.

/** Free Unsplash photos standing in for model previews and chat photos. */
const photo = (id: string) =>
  `https://images.unsplash.com/${id}?w=600&h=600&fit=crop&auto=format&q=70`;

export const customer = {
  name: "Ru Chern",
  initials: "RC",
  postalCode: "520856",
  area: "Tampines",
  /** Mock position of the customer for the map, near Tampines. */
  location: { latitude: 1.3525, longitude: 103.9446 },
};

export const colours: Colour[] = [
  { id: "white", name: "White", hex: "#f4f4f1" },
  { id: "charcoal", name: "Charcoal", hex: "#3a3d45" },
  { id: "grey", name: "Grey", hex: "#9a9ea8" },
  { id: "sand", name: "Sand", hex: "#d8c3a0" },
  { id: "blue", name: "Deep blue", hex: "#2f4a8a" },
];

export const materials = [
  { id: "PLA", label: "PLA", hint: "Rigid, indoor use" },
  { id: "PETG", label: "PETG", hint: "Tougher, handles heat" },
] as const;

export const savedModels: SavedModel[] = [
  {
    id: "organiser",
    name: "Modular cable organiser",
    image: photo("photo-1760348213270-7cd00b8c3405"),
    source: "printables.com",
    parts: 3,
    size: "118 × 64 × 40 mm",
    hex: "#3a3d45",
    isNew: true,
    grams: 46,
    minutes: 200,
  },
  {
    id: "shelf",
    name: "Hex wall shelf",
    image: photo("photo-1790009678682-c2a7f1706605"),
    source: "makerworld.com",
    parts: 1,
    size: "180 × 156 × 90 mm",
    hex: "#d8c3a0",
    grams: 88,
    minutes: 280,
  },
  {
    id: "label",
    name: "Desk drawer label holder",
    image: photo("photo-1650229068182-6931ccb389c2"),
    source: "label-holder.3mf",
    parts: 1,
    size: "40 × 12 × 18 mm",
    hex: "#3a3d45",
    grams: 6,
    minutes: 25,
  },
  {
    id: "headphones",
    name: "Over-ear headphone stand",
    image: photo("photo-1646771032150-6243ff3aea4d"),
    source: "printables.com",
    parts: 2,
    size: "140 × 110 × 270 mm",
    hex: "#9a9ea8",
    fit: {
      ok: false,
      message: "Too tall: scale to 94% to fit.",
    },
    grams: 120,
    minutes: 420,
  },
  {
    id: "planter",
    name: "Planter with drip tray",
    image: photo("photo-1604762525953-2c80447cc4a6"),
    source: "thingiverse.com",
    parts: 2,
    size: "120 × 120 × 110 mm",
    hex: "#f4f4f1",
    grams: 95,
    minutes: 330,
  },
];

/** Models from collected orders that are no longer in Saved, so they can be reordered. */
const orderedModels: SavedModel[] = [
  {
    id: "headphone-hook",
    name: "Under-desk headphone hook",
    image: photo("photo-1644874286981-c21d8f43e2f2"),
    source: "printables.com",
    parts: 1,
    size: "70 × 40 × 55 mm",
    hex: "#9a9ea8",
    grams: 32,
    minutes: 110,
  },
  {
    id: "knight",
    name: "Miniature knight",
    image: photo("photo-1586165368502-1bad197a6461"),
    source: "thingiverse.com",
    parts: 1,
    size: "28 × 28 × 40 mm",
    hex: "#9a9ea8",
    grams: 9,
    minutes: 45,
  },
  {
    id: "tower",
    name: "Castle tower",
    image: photo("photo-1733395531812-de3356c63a51"),
    source: "printables.com",
    parts: 2,
    size: "60 × 60 × 120 mm",
    hex: "#2f4a8a",
    grams: 28,
    minutes: 110,
  },
];

/** Every model the cart can hold: Saved plus models from past orders. */
export const models = [...savedModels, ...orderedModels];

export type IdeaCategory = "Desk" | "Home" | "Plants" | "Gaming";

/** Browse ideas: sample models makers recommend printing, by category. */
export const ideas: { modelId: string; category: IdeaCategory }[] = [
  { modelId: "organiser", category: "Desk" },
  { modelId: "planter", category: "Plants" },
  { modelId: "shelf", category: "Home" },
  { modelId: "headphones", category: "Desk" },
  { modelId: "knight", category: "Gaming" },
  { modelId: "label", category: "Desk" },
  { modelId: "tower", category: "Gaming" },
  { modelId: "headphone-hook", category: "Desk" },
];

/** An idea with no link has no model file either, so it can't be ordered. */
export const isIdeaWithoutFile = (model: SavedModel) =>
  !model.url && ideas.some((idea) => idea.modelId === model.id);

/**
 * Every maker near the customer. The first four can print the current cart.
 * areaCenter is the maker's planning area anchor (Tampines 1.3540,103.9450;
 * Simei 1.3432,103.9530; Bedok 1.3240,103.9300; Pasir Ris 1.3720,103.9490;
 * Bedok North 1.3330,103.9270; Paya Lebar 1.3180,103.8930) plus a fixed offset,
 * never an address. Distances are rounded to whole km from that point.
 */
export const owners: Owner[] = [
  {
    id: "junhao",
    name: "Jun Hao T.",
    initials: "JH",
    area: "Tampines",
    distance: "about 1 km",
    printer: "Bambu Lab P1S",
    prints: 31,
    areaCenter: { latitude: 1.358, longitude: 103.951 },
  },
  {
    id: "priya",
    name: "Priya R.",
    initials: "PR",
    area: "Simei",
    distance: "about 2 km",
    printer: "Prusa MK4",
    prints: 18,
    areaCenter: { latitude: 1.3412, longitude: 103.957 },
  },
  {
    id: "siti",
    name: "Siti N.",
    initials: "SN",
    area: "Bedok",
    distance: "about 3 km",
    printer: "Prusa MK4",
    prints: 52,
    areaCenter: { latitude: 1.327, longitude: 103.934 },
  },
  {
    id: "marcus",
    name: "Marcus L.",
    initials: "ML",
    area: "Pasir Ris",
    distance: "about 2 km",
    printer: "Creality K1",
    prints: 9,
    areaCenter: { latitude: 1.368, longitude: 103.946 },
  },
  {
    id: "weiming",
    name: "Wei Ming K.",
    initials: "WK",
    area: "Tampines",
    distance: "about 1 km",
    printer: "Bambu Lab A1",
    prints: 12,
    areaCenter: { latitude: 1.348, longitude: 103.938 },
  },
  {
    id: "daniel",
    name: "Daniel W.",
    initials: "DW",
    area: "Simei",
    distance: "about 2 km",
    printer: "Creality K1",
    prints: 14,
    areaCenter: { latitude: 1.3392, longitude: 103.96 },
  },
  {
    id: "hannah",
    name: "Hannah O.",
    initials: "HO",
    area: "Bedok",
    distance: "about 4 km",
    printer: "Bambu Lab A1 mini",
    prints: 7,
    areaCenter: { latitude: 1.322, longitude: 103.926 },
  },
  {
    id: "hafiz",
    name: "Hafiz M.",
    initials: "HM",
    area: "Bedok North",
    distance: "about 3 km",
    printer: "Prusa MK4",
    prints: 31,
    areaCenter: { latitude: 1.335, longitude: 103.924 },
  },
  {
    id: "farid",
    name: "Farid A.",
    initials: "FA",
    area: "Pasir Ris",
    distance: "about 3 km",
    printer: "Bambu Lab X1C",
    prints: 64,
    areaCenter: { latitude: 1.377, longitude: 103.955 },
  },
  {
    id: "grace",
    name: "Grace L.",
    initials: "GL",
    area: "Paya Lebar",
    distance: "about 6 km",
    printer: "Prusa XL",
    prints: 23,
    areaCenter: { latitude: 1.321, longitude: 103.897 },
  },
];

/** Makers who can print every line in the current cart. */
export const cartOwners = owners.filter((owner) =>
  ["junhao", "priya", "siti", "marcus"].includes(owner.id),
);

/** Makers nearby who can't print every line in the cart, with the reason. */
export const ineligibleOwners = [
  {
    name: "Wei Ming K.",
    initials: "WK",
    area: "Tampines",
    distance: "about 1 km",
    reason: "No PETG Charcoal",
  },
  {
    name: "Hannah O.",
    initials: "HO",
    area: "Bedok",
    distance: "about 4 km",
    reason: "Shelf too big for printer",
  },
];

export const MAX_OWNERS_FIRST_ROUND = 3;

/** Most makers a customer can choose when choosing makers again. */
export const MAX_OWNERS_AGAIN = 5;

/** Photos for ordered models that aren't in `models`, by model name. */
export const linePhotos: Record<string, string> = {
  "Monitor riser feet": photo("photo-1666771410140-0573b232426e"),
  "Monitor cable tray": photo("photo-1634839763121-58fcfed2a94a"),
  "Phone stand": photo("photo-1617975426095-f073792aef15"),
  "Replacement fridge knob": photo("photo-1784116740374-d11f491a5999"),
  "Cable clip": photo("photo-1603539444875-76e7684265f6"),
  "Shower caddy hook": photo("photo-1738521717525-7622d37199f6"),
};

/** Quick tags on the rating sheet, in order. */
export const ratingTags: { id: RatingTag; label: string }[] = [
  { id: "clean", label: "Clean prints" },
  { id: "on-time", label: "On time" },
  { id: "easy-pickup", label: "Easy pickup" },
  { id: "quick-replies", label: "Quick replies" },
  { id: "well-packed", label: "Well packed" },
];

export const statusLabel: Record<Order["status"], string> = {
  requested: "Requested",
  expired: "Not accepted",
  released: "Choose again",
  accepted: "Accepted",
  printing: "Printing",
  ready: "Ready to collect",
  collected: "Collected",
};

/** "3 h 20 min", "7 h", "45 min" */
export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
