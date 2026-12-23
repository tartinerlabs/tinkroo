import type { LineMeasure, UploadedFile } from "@web/lib/data/types";

export type Material = "PLA" | "PETG" | "TPU" | "ABS" | "ASA" | "PA-CF";

export type Colour = {
  id: string;
  name: string;
  hex: string;
};

/**
 * A model in Saved. Models saved from a link only have a name, the site and
 * the link: nothing is fetched from the model sites, so size, parts, fit and
 * estimates are unknown and the maker checks them from the link.
 */
export type SavedModel = {
  id: string;
  name: string;
  /** Where it came from, e.g. "Printables" or "label-holder.3mf". */
  source: string;
  /** Link to the model page, for models saved from a link. */
  url?: string;
  /** Tile colour when there is no photo (data, not a theme colour). */
  hex: string;
  /** Preview photo. Only sample models have one for now. */
  image?: string;
  isNew?: boolean;
  /** Known only for uploaded files (sample models for now). */
  parts?: number;
  size?: string;
  fit?: { ok: boolean; message: string };
  /** Rough filament (g) and print time (min) for one set, used for estimates. */
  grams?: number;
  minutes?: number;
  /** When and with which photo it was saved, so Undo puts it back as it was. */
  savedAt?: string;
  photoKey?: string;
};

export type CartLine = {
  modelId: string;
  /** The model as it was when added, so the line survives it leaving Saved. */
  model: SavedModel;
  material: Material;
  colourId: string;
  qty: number;
  note?: string;
  /** Unset until the model file is added. Needed to send the order. */
  file?: UploadedFile;
  /** Tinkroo's measurement of the file, for price estimates. Unset with no file. */
  measure?: LineMeasure;
};

export type Owner = {
  id: string;
  name: string;
  initials: string;
  area: string;
  /** Rounded to whole km, e.g. "about 3 km", so it can't pinpoint a home. */
  distance: string;
  printer: string;
  prints: number;
  /**
   * Where the maker's area circle sits on the map: their planning area's anchor
   * plus a fixed offset. Never their address.
   */
  areaCenter?: { latitude: number; longitude: number };
  /** The name on their profile, e.g. "Jun Hao Prints". Set when it came from the API. */
  displayName?: string;
  yearsExperience?: number;
  /** Opening hours, as the maker wrote them. */
  hours?: string;
  /** Each printer, e.g. { name: "Prusa CORE One", size: "250 × 220 × 270 mm" }. */
  printers?: { name: string; size: string }[];
  /** Materials with the colours in stock. */
  stock?: { material: Material; colours: Colour[] }[];
  /** "Jun 2026": when they started making on Tinkroo. */
  makerSince?: string;
};

export type RatingTag =
  | "clean"
  | "on-time"
  | "easy-pickup"
  | "quick-replies"
  | "well-packed";

/** The customer's rating of the maker, once per collected order. */
export type Rating = {
  stars: number;
  tags: RatingTag[];
  comment?: string;
};

export type ReportReason =
  | "wrong_print"
  | "broken_or_missing"
  | "no_show"
  | "other";

export type OrderStatus =
  | "requested"
  | "expired"
  | "released"
  | "accepted"
  | "printing"
  | "ready"
  | "collected";

export type OrderLine = {
  /** The saved model this line was ordered from, so it can be re-added to the cart. */
  modelId?: string;
  name: string;
  material: Material;
  colour: string;
  hex: string;
  image?: string;
  /** "118 × 64 × 40 mm". Unknown for models sent as a link. */
  size?: string;
  /** Link to the model page, for models sent as a link. */
  url?: string;
  qty: number;
};

export type ChatMessage = {
  id: string;
  /** "divider" marks where unread messages start (text like "3 new"). */
  kind: "system" | "mine" | "theirs" | "divider";
  text?: string;
  time?: string;
  /** Mock photo URL. */
  photo?: string;
};

export type OrderChat = {
  messages: ChatMessage[];
  /**
   * "ending" after collection, until the chat is deleted. "read_only" after a
   * release or cancel.
   */
  state: "open" | "ending" | "read_only" | "deleted";
  deletesOn?: string;
  daysLeft?: number;
  deletedOn?: string;
};

export type Order = {
  id: string;
  code: string;
  title: string;
  status: OrderStatus;
  lines: OrderLine[];
  /** Filament (g) and print time (min) for the order, when every line has them. */
  grams?: number;
  minutes?: number;
  /** Makers the request went to, while it is still a request. */
  candidates?: {
    owner: Owner;
    state: "waiting" | "declined";
    note?: string;
  }[];
  sentAt?: string;
  expiresIn?: string;
  expiresAt?: string;
  owner?: Owner & { postalCode?: string };
  /** From acceptance: the pickup code, plus the window once it is ready. */
  pickup?: { window?: string; collectionCode?: string };
  releasedBy?: string;
  releaseReason?: string;
  releasedAt?: string;
  expiredAt?: string;
  /** Request round, starting at 1. Goes up each time owners are chosen again. */
  round?: number;
  /** Makers asked in earlier rounds, hidden when choosing makers again. */
  askedBefore?: Owner[];
  /** Most owners the customer can choose when choosing again. */
  maxOwners?: number;
  /** The Maker entered the pickup code, so the customer can confirm. */
  handedOver: boolean;
  collectedAt?: string;
  /** The maker's total from acceptance, e.g. "S$ 12.50", and their note. */
  price?: { total: string; note?: string };
  /** "S$ 0.50", added to the maker's total when paying. */
  serviceFee: string;
  /** The maker's total plus the fee, while there is a price. */
  total?: string;
  /** Accepted with a price and not paid yet. */
  awaitingPayment: boolean;
  /** "6 pm tomorrow": pay by then to keep the maker's date. */
  payBy?: string;
  payment?: {
    /** "Apple Pay", "Google Pay" or "card" */
    method: string;
    /** "15 Dec 2026, 3:12 pm" */
    at: string;
    /** "Today, 3:12 pm" or "15 Dec, 3:12 pm" */
    when: string;
    total: string;
    receiptNumber: string;
  };
  /** A problem the customer reported, while it's open. */
  report?: { reason: ReportReason; at: string };
  /** The customer declined the last maker's price (not released by them). */
  declinedPrice?: boolean;
  /** The time to pay the last maker ended. */
  unpaid?: boolean;
  /** The day the maker said it will be ready, e.g. "Fri 18 Dec". */
  readyBy?: string;
  /** Set once the customer rated a collected order. */
  rating?: Rating;
  chat?: OrderChat;
  timeline: { label: string; date?: string }[];
  unread?: number;
  summary: string;
};
