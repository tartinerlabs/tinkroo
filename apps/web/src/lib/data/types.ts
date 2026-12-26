/**
 * Domain types shared by every page. When the API lands, these should be
 * replaced by (or checked against) the types inferred from it.
 *
 * The app bundles this file, so no server imports.
 *
 * Rules these types encode (decided 10 Dec):
 * - A customer sends a whole cart as ONE request (header + lines) to up to 3
 *   owners (5 in later rounds). The first to accept gets it; the others are cleared.
 * - Owners accept, decline or release the whole order, never part of it.
 * - Before accepting, an owner sees specs plus the customer's area and distance
 *   only. The customer's first name + initial shows after accepting.
 * - Location is never a street or unit: owners have an area and a postal code.
 * - The collection code never reaches the owner's browser: the server compares it.
 */

export const MATERIAL_IDS = [
  "pla",
  "petg",
  "tpu",
  "abs",
  "asa",
  "pa-cf",
] as const;

export type MaterialId = (typeof MATERIAL_IDS)[number];

export type Material = {
  id: MaterialId;
  name: string;
  tag: string;
  hint: string;
};

export type Colour = { id: string; name: string; hex: string };

/**
 * One status list everywhere: Requested, Accepted, Printing, Ready to collect,
 * Collected. A request can also be Expired; an accepted order can be Released
 * by its owner (back to the customer to choose again) or Cancelled by the customer.
 */
export type OrderStatus =
  | "requested"
  | "expired"
  | "released"
  | "accepted"
  | "printing"
  | "ready"
  | "collected"
  | "cancelled";

/** An order's status as its accepted (or former) owner sees it. */
export type JobStatus = Extract<
  OrderStatus,
  "accepted" | "printing" | "ready" | "collected" | "released" | "cancelled"
>;

/** How far the customer will travel to collect (customer /orders harness only). */
export type TravelRange = "area" | "km5" | "km10";

export type Person = { id: string; name: string; initials: string };

export type OwnerSummary = Person & {
  area: string;
  /** The first printer's "Brand Model", e.g. "Bambu Lab P1S". Empty before setup. */
  printer: string;
  printsDone: number;
};

// ---------- the Maker declaration form (decided 16 Dec; replaces connecting the printer) ----------

export const PRINTER_BRANDS = [
  "Prusa",
  "Bambu Lab",
  "Creality",
  "Elegoo",
  "Anycubic",
  "Other",
] as const;
export type PrinterBrand = (typeof PRINTER_BRANDS)[number];

export const PRINTER_TECHNOLOGIES = ["FDM", "SLA", "MSLA", "SLS"] as const;
export type PrinterTechnology = (typeof PRINTER_TECHNOLOGIES)[number];

/** Nozzle sizes a Maker can tick, in mm. FDM printers only. */
export const NOZZLE_SIZES_MM = [0.2, 0.4, 0.6, 0.8] as const;

export const COLOUR_SYSTEMS = [
  "AMS",
  "MMU",
  "INDX",
  "Toolchanger",
  "Other",
] as const;
export type ColourSystem = (typeof COLOUR_SYSTEMS)[number];

/**
 * Photos of one printer, for Tinkroo's check only: customers never see them.
 * Each is an image data URL (JPEG, PNG or WebP, 400 KB at most); seeds use
 * https URLs.
 */
export type PrinterPhotos = {
  /** The printer itself. Required. */
  printer: string;
  /** Its serial number label, if the Maker can. */
  serial?: string;
  /** Something printed on it; shows filament or resin. */
  print?: string;
};

/**
 * Stands in for a saved photo in setup and profile data, so lists don't carry
 * the photo itself. Sent back in a save, it keeps the saved photo.
 */
export const SAVED_PHOTO = "saved";

/**
 * One of a Maker's printers. Required: brand, model, technology, build volume
 * and a photo of the printer. A request fits the Maker if it fits ANY of their
 * printers.
 */
export type Printer = {
  id: string;
  brand: PrinterBrand;
  /** e.g. "CORE One+". */
  model: string;
  /** The Maker's own name for it, e.g. "Printer 01". */
  nickname?: string;
  technology: PrinterTechnology;
  /** Width × depth × height in millimetres. */
  buildVolumeMm: [number, number, number];
  /** FDM only; values from NOZZLE_SIZES_MM. */
  nozzlesMm?: number[];
  /** Prints more than one colour in a model. */
  multiColour: boolean;
  /** Only when multiColour. */
  colourSystem?: ColourSystem;
  /** Only when multiColour: 2–16. */
  maxColours?: number;
  multiMaterial?: boolean;
  enclosed?: boolean;
  /** Smallest and largest layer height, in mm, e.g. [0.08, 0.3]. */
  layerHeightMm?: [number, number];
  /** Private to the Maker and Tinkroo. */
  photos: PrinterPhotos;
};

/** What addPrinter / updatePrinter take. */
export type PrinterInput = Omit<Printer, "id">;

/** A printer as customers see it. */
export type PrinterSummary = Pick<Printer, "brand" | "model" | "buildVolumeMm">;

export type MakerKind = "individual" | "business";

/**
 * The Maker's profile from the declaration form. Customers see ONLY
 * displayName, yearsExperience and hours; the rest is private to
 * Tinkroo. Country is always Singapore; the service location is the pickup step.
 */
export type MakerProfile = {
  /** Display name or company name, e.g. "Jun Hao Prints". */
  displayName: string;
  kind: MakerKind;
  /** ACRA UEN, 9–10 letters and digits, uppercase. Registered businesses only. */
  uen?: string;
  /** Whole years of 3D printing, 0–60. */
  yearsExperience?: number;
  /** Free text, e.g. "Weekdays 7-10 pm, weekends 10 am-6 pm". Max 120 characters. */
  hours?: string;
  /** Private contact number. */
  phone?: string;
};

/** What saveMakerProfile takes. */
export type MakerProfileInput = MakerProfile;

/** A material a Maker has in stock, as customers see it. */
export type MakerStock = { material: MaterialId; colours: Colour[] };

/** An owner as a nearby customer sees them, before or while choosing them. */
export type Maker = OwnerSummary & {
  /** Distance between the customer and this owner. */
  distanceKm: number;
  /**
   * The owner's planning area anchor plus a fixed offset, for a map circle.
   * Never their address. Unset while unknown: the app then shows no map.
   */
  areaCenter?: { latitude: number; longitude: number };
  /** The profile's display name, or the person's name before setup. */
  displayName: string;
  yearsExperience?: number;
  /** Opening hours, as the Maker wrote them. */
  hours?: string;
  printers: PrinterSummary[];
  /** Materials with at least one colour in stock. */
  stock: MakerStock[];
  /** When they started making on Tinkroo (ISO date). */
  makerSince: string;
};

/** An owner a request went to, as the customer sees them. */
export type Candidate = {
  maker: Maker;
  state: "waiting" | "declined" | "accepted" | "cleared" | "expired";
  /** The owner's reason, when they declined. */
  note?: string;
};

/** The customer's side of an order's chat, without the messages. */
export type OrderChatSummary = {
  state: ChatState;
  /** Owner messages the customer hasn't read. */
  unread: number;
  /** When the chat will be (or was) deleted (ISO). */
  deletesOn?: string;
};

/** An uploaded model file (customer /orders harness). */
export type ModelFile = {
  name: string;
  sizeBytes: number;
  /** Width × depth × height in millimetres. */
  dimensionsMm: [number, number, number];
};

/** One model in an order, with its own material, colour and quantity. */
export type OrderLine = {
  id: string;
  /** Model name, e.g. "Hex wall shelf". */
  name: string;
  material: MaterialId;
  colour: Colour;
  quantity: number;
  /**
   * Width × depth × height in millimetres. Missing for models sent as a link:
   * the maker checks the size from the link before accepting.
   */
  sizeMm?: [number, number, number];
  /** Estimated filament (g) and print time (min) for one piece, when known. */
  gramsEach?: number;
  minutesEach?: number;
  /** Filament and print time for the whole line (× quantity), when known. */
  grams?: number;
  minutes?: number;
  /** Link to the model page (Printables, MakerWorld or Thingiverse). */
  sourceUrl?: string;
  /** Number of model files (STL/3MF) for this line. */
  fileCount: number;
  /** The customer's note about this model. */
  note?: string;
};

/** A print file, only unlocked for the accepted owner. */
export type JobFile = {
  id: string;
  name: string;
  sizeBytes: number;
  lineId: string;
  /** The line's model name. */
  modelName: string;
};

/** Totals across every line. */
export type OrderTotals = {
  models: number;
  pieces: number;
  /** Sum over the lines whose estimates are known; unset when none are. */
  grams?: number;
  minutes?: number;
  fileCount: number;
  /** Longest side of the largest model, in mm; unset when no line has a size. */
  largestMm?: number;
};

export type OrderEvent = { status: OrderStatus; at: string };

/** Why an accepted order went back to the customer. */
export type ReleaseCause = "makerReleased" | "priceDeclined" | "notPaid";

export type Release = {
  ownerName: string;
  /** The maker's own words, when they released it. */
  reason: string;
  at: string;
  cause: ReleaseCause;
  /** Any cause but the maker's. Only for installed app builds that don't know `cause`. */
  byCustomer?: boolean;
};

export type PaymentMethod = "apple_pay" | "google_pay" | "card";

/** The customer's Stripe payment for an accepted order. */
export type Payment = {
  method: PaymentMethod;
  at: string;
  /** The maker's total plus the service fee. */
  totalCents: number;
  /** "R-20261215-0042" */
  receiptNumber: string;
};

export const REPORT_REASONS = [
  "wrong_print",
  "broken_or_missing",
  "no_show",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** A problem the customer reported. The maker isn't paid while it's open. */
export type OrderReport = {
  reason: ReportReason;
  details?: string;
  at: string;
};

export const RATING_TAGS = [
  "clean",
  "on-time",
  "easy-pickup",
  "quick-replies",
  "well-packed",
] as const;
export type RatingTag = (typeof RATING_TAGS)[number];

/** A customer's rating of the Maker, once per collected order. */
export type Rating = {
  orderId: string;
  /** 1–5. */
  stars: number;
  tags: RatingTag[];
  comment?: string;
  customerFirstName: string;
  at: string;
};

export type RatingInput = Pick<Rating, "stars" | "tags" | "comment">;

/** One item in the customer's in-app notifications, derived from their orders. */
export type OrderNotification = {
  id: string;
  kind: "accepted" | "photo" | "ready" | "expired" | "released";
  orderId: string;
  /** The order code, e.g. "TK-1041". */
  code: string;
  text: string;
  at: string;
  read: boolean;
};

/** An order as its customer sees it (temporary /orders harness). */
export type Order = OrderTotals & {
  id: string;
  title: string;
  lines: OrderLine[];
  /**
   * The first line's model, material, colour and quantity, for the single-model
   * harness pages. Size and estimates are unset when it was sent as a link.
   */
  file: Omit<ModelFile, "dimensionsMm"> & {
    dimensionsMm?: ModelFile["dimensionsMm"];
  };
  material: MaterialId;
  colour: Colour;
  quantity: number;
  notes?: string;
  gramsEach?: number;
  minutesEach?: number;
  pickupArea: string;
  travel: TravelRange;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
  events: OrderEvent[];
  owner?: OwnerSummary;
  /** Set by the owner when accepting (ISO date). */
  expectedReadyOn?: string;
  /** The maker's total, from acceptance on. */
  quote?: Quote;
  /** Tinkroo's fee, added to the maker's total when paying. */
  serviceFeeCents: number;
  /** Set once the customer paid. Printing starts after this. */
  payment?: Payment;
  /** While accepted and unpaid: pay by then to keep the maker's date. */
  payBy?: string;
  report?: OrderReport;
  /** From acceptance on: the owner's postal code; the window once Ready. */
  pickup?: { postalCode: string; window?: string };
  /** Shown to the customer from acceptance on; the owner types it in at handover. */
  collectionCode?: string;
  /** When the owner confirmed handover; the customer then confirms collection. */
  handedOverAt?: string;
  /** Last time an owner released this order. */
  release?: Release;
  /** Request round, starting at 1. Goes up each time the customer chooses again. */
  round: number;
  /** Owners the current round went to. */
  candidates: Candidate[];
  /**
   * Owners asked or released in earlier rounds, including a round that just
   * ended. They can't be asked again.
   */
  askedBefore: Maker[];
  sentAt?: string;
  expiresAt?: string;
  acceptedAt?: string;
  printingAt?: string;
  readyAt?: string;
  collectedAt?: string;
  cancelledAt?: string;
  /** The chat with the current owner, or the last one who released it. */
  chat?: OrderChatSummary;
  /** The customer's rating, once they rated a collected order. */
  rating?: Rating;
};

/** A day the owner can say an order will be ready, when accepting. */
export type ReadyOnOption = {
  /** YYYY-MM-DD, Singapore time. */
  isoDate: string;
  label: "Tomorrow" | "In 2 days" | "In 3 days" | "In 1 week";
  /** Their usual time to print if they set one, else from the total print time. */
  suggested: boolean;
  /** Suggested because it's the Maker's usual time to print. */
  usual: boolean;
};

/** Whether this owner's printer and stock suit a line. */
export type LineCheck = { fits: boolean; inStock: boolean };

/**
 * A request as one candidate owner sees it, before accepting: specs, the
 * customer's area and distance. Never the customer's name, never files.
 */
export type Request = OrderTotals & {
  id: string;
  title: string;
  lines: (OrderLine & { check: LineCheck })[];
  /**
   * open: waiting for this owner. cleared: another owner accepted first (or
   * the customer cancelled). declined: this owner declined (undo is allowed
   * while the request is open). expired: no one accepted in 24 h.
   * accepted: this owner accepted it; open /maker/jobs/[id] instead.
   */
  state: "open" | "cleared" | "declined" | "expired" | "accepted";
  /** Why it was cleared, when state is "cleared". */
  clearedBy?: "other_owner" | "customer_cancelled";
  customerArea: string;
  /** Distance between the customer and this owner. */
  distanceKm: number;
  /** "Sent to you and N others". */
  otherOwners: number;
  /** Other owners still waiting when it was accepted, whose copies were cleared. */
  clearedOwners: number;
  sentAt: string;
  expiresAt: string;
  /**
   * This maker's estimate as the customer saw it when the request was sent.
   * Unset when a file couldn't be measured or the maker had no prices then.
   * A total above highCents needs a note for the customer.
   */
  estimate?: MakerEstimate;
};

/** One of the owner's four steps: Accepted, Printing, Ready, Handed over. */
export type JobStep = {
  key: "accepted" | "printing" | "ready" | "handed_over";
  label: "Accepted" | "Printing" | "Ready" | "Handed over";
  /** When the step was reached (ISO), if it was. */
  at?: string;
  state: "done" | "current" | "todo";
};

/**
 * An order as its accepted owner sees it. Includes the customer's first name
 * and initial. NEVER includes the collection code.
 */
export type Job = OrderTotals & {
  id: string;
  title: string;
  status: JobStatus;
  lines: OrderLine[];
  files: JobFile[];
  /** Lines the owner has ticked as printed. */
  printedLineIds: string[];
  customer: Person & {
    /** "Ru Chern"; `name` is first name + initial, e.g. "Ru Chern C." */
    firstName: string;
    area: string;
    distanceKm: number;
    ordersCount: number;
  };
  acceptedAt: string;
  /** The date the owner said it will be ready (ISO date, YYYY-MM-DD). */
  readyOn: string;
  /** The total this owner gave when accepting. Unset on jobs from before pricing. */
  quote?: Quote;
  /** When the customer paid. Printing can start only after this. */
  paidAt?: string;
  /** While accepted and unpaid: the customer pays by then, or the request goes back to them. */
  payBy?: string;
  printingAt?: string;
  readyAt?: string;
  /** Chosen when marking ready. */
  pickupWindow?: string;
  /** Set when the owner entered the right code. */
  handedOverAt?: string;
  /** Set when the customer confirmed collection. */
  collectedAt?: string;
  /** How this owner's part ended, when status is "released". */
  release?: Pick<Release, "reason" | "at" | "cause">;
  /** When the customer cancelled, when status is "cancelled". */
  cancelledAt?: string;
  steps: JobStep[];
  /** Customer messages this owner hasn't read. */
  unread: number;
  chatState: ChatState;
  /** When the chat is deleted (ISO). Unset while a dispute holds it, or before the order ends. */
  chatDeletesOn?: string;
};

/** My jobs, grouped. Empty groups are left out. */
export type JobGroup = {
  key: "ready" | "printing" | "accepted" | "collected" | "closed";
  title: string;
  jobs: Job[];
};

/**
 * open: customer and owner can message. ending: the order was handed over and
 * collected, messages still allowed until deletion. read_only: released or
 * cancelled. deleted: messages are gone.
 */
export type ChatState = "open" | "ending" | "read_only" | "deleted";

export type ChatMessage = {
  id: string;
  /** Relative to the viewer. */
  kind: "system" | "mine" | "theirs";
  text?: string;
  /** A short-lived link to the photo, or a data URL while it's sending. */
  photo?: string;
  at: string;
};

/** The customer's chat with the order's maker. */
export type OrderChat = {
  orderId: string;
  state: ChatState;
  messages: ChatMessage[];
  /** The first maker message the customer hadn't read before opening the chat. */
  firstUnreadId?: string;
  /** When the chat will be (or was) deleted (ISO). */
  deletesOn?: string;
};

export type JobChat = {
  jobId: string;
  state: ChatState;
  messages: ChatMessage[];
  /** The first message this owner hadn't read before opening the chat. */
  firstUnreadId?: string;
  /** When the chat will be (or was) deleted (ISO). Unset while held by a dispute. */
  deletesOn?: string;
  /** An open dispute keeps the chat until it's resolved. */
  disputeOpen: boolean;
  customer: Person & { firstName: string };
};

export type StockMaterial = {
  material: MaterialId;
  spools: number;
  colours: Colour[];
};

/**
 * A maker's rates, in Singapore cents. A guide for the one total they give when
 * accepting; customers never see these, only that total.
 */
export type MakerPrices = {
  minOrderCents: number;
  /** Added once per order. */
  setupFeeCents: number;
  /** Per gram, for each material the maker has priced. */
  perGramCents: Partial<Record<MaterialId, number>>;
  /** For prints over 10 hours, charged for every hour of the print. */
  longPrintPerHourCents: number;
  /** For each model printed in 2 or more colours. */
  multiColourPerModelCents: number;
  /** Extra for orders needed sooner than the maker's usual time. */
  urgentPercent: number;
  /** Optional lump-sum price for this many copies of one model. */
  bulk?: { pieces: number; totalCents: number };
};

/** The maker's total for an order, given when accepting. */
export type Quote = {
  totalCents: number;
  /** What the price includes, for the customer. */
  note?: string;
};

export type OwnerProfile = OwnerSummary & {
  acceptingJobs: boolean;
  /** The postal code on this person's customer profile, offered for pickup. */
  savedPostalCode: string;
  /** Shown to a customer only after the owner accepts their request. */
  postalCode: string;
  /** The first printer's, width × depth × height in mm; [0, 0, 0] before setup. */
  buildVolumeMm: [number, number, number];
  /** Unset until the profile step is saved. */
  profile?: MakerProfile;
  printers: Printer[];
  /** When they started making on Tinkroo (ISO date). */
  makerSince: string;
  stock: StockMaterial[];
  /** Unset until the prices step is saved. */
  prices?: MakerPrices;
};

/** A printer model offered in setup. */
export type PrinterModel = {
  /** "Brand Model", e.g. "Prusa CORE One+". */
  name: string;
  brand: PrinterBrand;
  model: string;
  /** Width × depth × height in millimetres. */
  buildVolumeMm: [number, number, number];
};

/** Owner setup at /maker/onboarding: profile, printers, filament, pickup, prices, payouts, then live. */
export type OwnerOnboarding = {
  /** Display name and kind, plus the UEN for a registered business. */
  profile: boolean;
  /** At least one printer, and every printer has a printer photo. */
  printers: boolean;
  filament: boolean;
  pickup: boolean;
  prices: boolean;
  /** Stripe has turned payouts on (`stripe_transfers` is `active`). */
  payouts: boolean;
  /** Payouts started: a Stripe account exists. */
  payoutsStarted: boolean;
  /** Stripe is waiting on the Maker for more details. */
  payoutsActionNeeded: boolean;
  /** 0–6. */
  doneCount: number;
  /** All six steps done, so Accept new requests can be turned on. */
  canGoLive: boolean;
  acceptingJobs: boolean;
};

/** Counts for the owner navigation. */
export type OwnerNavCounts = {
  /** Open requests waiting for this owner. */
  requests: number;
  /** Jobs accepted, printing or ready. */
  activeJobs: number;
};

/** What a new order can be made in, given owners near the customer. */
export type OrderOptions = {
  materials: Material[];
  colours: Colour[];
  /** Every colour a Maker can stock, whether or not anyone stocks it yet. */
  palette: Colour[];
  areas: string[];
};

/** One model in a request sent from the app's cart. */
export type NewRequestLine = {
  name: string;
  material: MaterialId;
  colourId: string;
  quantity: number;
  /** Width × depth × height in millimetres. Missing for models sent as a link. */
  sizeMm?: [number, number, number];
  /** Missing when unknown (models sent as a link). */
  gramsEach?: number;
  minutesEach?: number;
  /** The uploaded model file. Every line needs one to send the request. */
  file?: UploadedFile;
  /** Link to the model page (Printables, MakerWorld or Thingiverse). */
  sourceUrl?: string;
  note?: string;
};

/** A model file uploaded to the private model-files bucket. */
export type UploadedFile = {
  key: string;
  name: string;
  sizeBytes: number;
};

/** Where to upload a model file: a short-lived link straight to storage. */
export type ModelUpload = {
  key: string;
  url: string;
  /** Send these headers with the upload. */
  headers: Record<string, string>;
};

/**
 * A model in a customer's Saved or cart, as the account keeps it for the app
 * and the web. Models saved from a link have no size; the file of a model
 * saved from a file stays on the device it came from.
 */
export type CustomerModel = {
  /** "printables:12345" for links, "file-…" for files. */
  id: string;
  name: string;
  source: string;
  url?: string;
  hex: string;
  sizeMm?: [number, number, number];
  fileCount?: number;
};

export type CustomerSavedModel = CustomerModel & {
  /** A short-lived link to the customer's own photo of it. */
  image?: string;
  /** Where that photo is kept, so Undo can put it back. */
  photoKey?: string;
  savedAt: string;
};

export type CustomerCartLine = {
  /** The model as it was when added, so the line survives it leaving Saved. */
  model: CustomerModel & { image?: string };
  material: MaterialId;
  colourId: string;
  quantity: number;
  note?: string;
  /** Unset until the customer adds the model file. */
  file?: UploadedFile;
  /** OrcaSlicer's measurement of that file, for price estimates. Unset with no file. */
  measure?: LineMeasure;
};

/**
 * A cart line's file as Tinkroo measured it (sliced with the standard profile
 * in the line's material), for one piece.
 */
export type LineMeasure =
  | { state: "measuring" }
  | { state: "done"; gramsEach: number; minutesEach: number }
  | { state: "failed" };

/**
 * One maker's price estimate for a whole order, in Singapore cents: their own
 * rates on the measured grams and hours. The customer sees lowCents–highCents,
 * cents × 0.85 rounded down and cents × 1.15 rounded up, to whole dollars.
 */
export type PriceEstimate = {
  cents: number;
  lowCents: number;
  highCents: number;
};

/** A maker's own estimate, with how it was worked out from their rates. */
export type MakerEstimate = PriceEstimate & {
  breakdown: { label: string; cents: number }[];
};

/** Saved, the cart and the pickup postal code of the signed-in customer. */
export type CustomerItems = {
  /** Newest first. */
  saved: CustomerSavedModel[];
  /** Oldest first. */
  cart: CustomerCartLine[];
  pickup?: { postalCode: string; area: string };
};

/**
 * What a device kept before the customer logged in, merged into the account
 * once. The account's own copies win.
 */
export type LocalCustomerItems = {
  /** `photo` is an image data URL. */
  saved: (CustomerModel & { photo?: string; savedAt?: string })[];
  cart: (Omit<CustomerCartLine, "model"> & { model: CustomerModel })[];
  postalCode?: string;
};

/** Owners near the customer, split by whether they can print every line. */
export type NearbyMakers = {
  /** Nearest first. */
  eligible: Maker[];
  ineligible: { maker: Maker; reason: string }[];
  /**
   * ready: every line is measured; estimates has one per eligible maker with
   * prices. measuring: a file is still being measured. unavailable: a file
   * couldn't be measured, so makers price the order when they accept.
   */
  estimateState?: "ready" | "measuring" | "unavailable";
  /** By maker id. */
  estimates?: Record<string, PriceEstimate>;
  /**
   * How far the customer said they'll travel, in km, when no Maker within it
   * can print this but one further away can.
   */
  onlyBeyondKm?: number;
};

/** Machine-readable reasons a mutation failed, for UI that reacts to a specific case. */
export type ActionErrorCode =
  | "not_found"
  | "invalid_state"
  | "taken"
  | "already_yours"
  | "own_order"
  | "expired"
  | "cancelled"
  | "no_stock"
  | "paused"
  | "wrong_code"
  | "read_only"
  | "invalid_input"
  /** A partner service (such as Stripe) couldn't be reached; try again. */
  | "unavailable";

/** Mutations return a result instead of throwing, so forms can show the message. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: ActionErrorCode };

/**
 * A model in Saved. Models saved from a link have only a name, the site and
 * the link: nothing is fetched from the model sites, so size and estimates are
 * unknown and the Maker checks them from the link.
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
  image?: string;
  /** Known only for some models. */
  sizeMm?: [number, number, number];
  gramsEach?: number;
  minutesEach?: number;
  fileCount?: number;
  /** When and with which photo it was saved, so Undo puts it back as it was. */
  savedAt?: string;
  photoKey?: string;
};
