import type { Colour, Order, RatingTag, SavedModel } from "@mobile/data/types";

// Sample data copied from the approved design canvas. Replace with API calls later.

/** Free Unsplash photos standing in for model previews and chat photos. */
const photo = (id: string) =>
  `https://images.unsplash.com/${id}?w=600&h=600&fit=crop&auto=format&q=70`;

export const colours: Colour[] = [
  { id: "white", name: "White", hex: "#f4f4f1" },
  { id: "charcoal", name: "Charcoal", hex: "#3a3d45" },
  { id: "grey", name: "Grey", hex: "#9a9ea8" },
  { id: "sand", name: "Sand", hex: "#d8c3a0" },
  { id: "blue", name: "Deep blue", hex: "#2f4a8a" },
  { id: "black", name: "Black", hex: "#1d1e22" },
];

/** A line's colour. One this version doesn't know never gets another's name. */
export const colourOf = (id: string): Colour =>
  colours.find((c) => c.id === id) ?? {
    id,
    name: "Another colour",
    hex: "#e7e5e4",
  };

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

const STATUS_LABEL: Record<Order["status"], string> = {
  requested: "Requested",
  expired: "Not accepted",
  released: "Choose again",
  accepted: "Accepted",
  printing: "Printing",
  ready: "Ready to collect",
  collected: "Collected",
};

/** A newer server may send a status this version doesn't know. */
export const statusLabel = (status: Order["status"]) =>
  STATUS_LABEL[status] ?? "Updated";

/** "3 h 20 min", "7 h", "45 min" */
export function formatMinutes(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
