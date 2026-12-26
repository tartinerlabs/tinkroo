// The row shapes the data layer builds from Postgres for its views.

import type {
  MakerEstimate,
  MakerPrices,
  MakerProfile,
  MaterialId,
  OrderEvent,
  OrderReport,
  OrderStatus,
  Payment,
  Printer,
  Quote,
  RatingTag,
  ReleaseCause,
  TravelRange,
} from "../types";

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
    cause: ReleaseCause;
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
