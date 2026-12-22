import { defineRelationsPart, sql } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSequence,
  primaryKey,
  real,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type {
  MakerEstimate,
  OrderStatus,
  PaymentMethod,
  RatingTag,
  ReportReason,
  TravelRange,
} from "../../lib/data/types";
import { MATERIAL_IDS, REPORT_REASONS } from "../../lib/data/types";
import { users } from "./auth";
import { makerProfiles } from "./makers";

export const ORDER_STATUSES = [
  "requested",
  "expired",
  "released",
  "accepted",
  "printing",
  "ready",
  "collected",
  "cancelled",
] as const satisfies readonly OrderStatus[];

const TRAVEL_RANGES = [
  "area",
  "km5",
  "km10",
] as const satisfies readonly TravelRange[];

/** Order numbers as customers see them: TK-1001, TK-1002, … */
export const orderNumbers = pgSequence("order_numbers", { startWith: 1001 });

/** One customer request, from sending it to Makers until it is collected. */
export const orders = snakeCase.table(
  "orders",
  {
    id: text().primaryKey().default(sql`'TK-' || nextval('order_numbers')`),
    customerUserId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The accepted Maker, while there is one. */
    makerUserId: text().references(() => makerProfiles.userId),
    title: text().notNull(),
    pickupArea: text().notNull(),
    travel: text({ enum: TRAVEL_RANGES }).notNull().default("km5"),
    status: text({ enum: ORDER_STATUSES }).notNull(),
    /** Each "choose again" starts a new round of Makers. */
    round: integer().notNull().default(1),
    sentAt: timestamp(),
    expiresAt: timestamp(),
    acceptedAt: timestamp(),
    /** The day the Maker said it will be ready. */
    readyOn: date({ mode: "string" }),
    /** The accepted Maker's total, in cents. Cleared on release. */
    quoteTotalCents: integer(),
    quoteNote: text(),
    printingAt: timestamp(),
    readyAt: timestamp(),
    pickupWindow: text(),
    /** Server only. Never sent to the Maker. */
    collectionCode: text(),
    handedOverAt: timestamp(),
    collectedAt: timestamp(),
    cancelledAt: timestamp(),
    ratingStars: integer(),
    ratingTags: text().$type<RatingTag>().array(),
    ratingComment: text(),
    ratedAt: timestamp(),
    reportReason: text({ enum: REPORT_REASONS }).$type<ReportReason>(),
    reportDetails: text(),
    reportedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index().on(table.customerUserId),
    index().on(table.makerUserId),
    index().on(table.expiresAt).where(sql`${table.status} = 'requested'`),
  ],
);

/** One model in an order. */
export const orderLines = snakeCase.table("order_lines", {
  id: uuid().primaryKey().defaultRandom(),
  orderId: text()
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  position: integer().notNull(),
  name: text().notNull(),
  material: text({ enum: MATERIAL_IDS }).notNull(),
  colourId: text().notNull(),
  quantity: integer().notNull(),
  /** Unset for models sent as a link: the Maker checks them from the link. */
  sizeMm: integer().array(),
  gramsEach: real(),
  minutesEach: real(),
  /** Link to the model page, when the model came from one. */
  sourceUrl: text(),
  note: text(),
  /** Ticked off by the Maker while printing. Cleared on release. */
  printedAt: timestamp(),
});

/** A model file the customer uploaded; the key is in the private model-files bucket. */
export const orderLineFiles = snakeCase.table("order_line_files", {
  id: uuid().primaryKey().defaultRandom(),
  lineId: uuid()
    .notNull()
    .references(() => orderLines.id, { onDelete: "cascade" }),
  name: text().notNull(),
  sizeBytes: integer().notNull(),
  storageKey: text(),
});

/** The Makers each round was sent to. Earlier rounds are kept. */
export const orderCandidates = snakeCase.table(
  "order_candidates",
  {
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    round: integer().notNull(),
    makerUserId: text()
      .notNull()
      .references(() => makerProfiles.userId, { onDelete: "cascade" }),
    state: text({
      enum: ["waiting", "declined", "accepted", "cleared", "expired"],
    }).notNull(),
    distanceKm: real().notNull(),
    /** This Maker's estimate as the customer saw it when sent. Unset without one. */
    estimate: jsonb().$type<MakerEstimate>(),
    /** Optional reason given when declining. */
    note: text(),
    /** The Maker dismissed the "accepted by someone else" card. */
    dismissedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.round, table.makerUserId] }),
    index().on(table.makerUserId),
  ],
);

/** A Maker gave the order back, or the customer declined their price. */
export const orderReleases = snakeCase.table("order_releases", {
  id: uuid().primaryKey().defaultRandom(),
  orderId: text()
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  makerUserId: text()
    .notNull()
    .references(() => makerProfiles.userId, { onDelete: "cascade" }),
  reason: text().notNull(),
  at: timestamp().notNull().defaultNow(),
  /** That Maker's own step times, since the order's are reset. */
  acceptedAt: timestamp(),
  printingAt: timestamp(),
  /** The customer declined the price. */
  byCustomer: boolean().notNull().default(false),
});

/** Every status the order passed through, for its timeline. */
export const orderEvents = snakeCase.table("order_events", {
  id: uuid().primaryKey().defaultRandom(),
  orderId: text()
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  status: text({ enum: ORDER_STATUSES }).notNull(),
  at: timestamp().notNull().defaultNow(),
});

/** One chat per order and Maker: only the customer and that Maker see it. */
export const orderChats = snakeCase.table(
  "order_chats",
  {
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    makerUserId: text()
      .notNull()
      .references(() => makerProfiles.userId, { onDelete: "cascade" }),
    customerLastReadAt: timestamp(),
    makerLastReadAt: timestamp(),
    /** When the chat turned read-only (release or cancel). */
    closedAt: timestamp(),
    disputeOpen: boolean().notNull().default(false),
    deletedAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.makerUserId] }),
    index().on(table.makerUserId),
  ],
);

export const orderChatMessages = snakeCase.table(
  "order_chat_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: text().notNull(),
    makerUserId: text().notNull(),
    /** Unset for messages from Tinkroo. */
    authorUserId: text().references(() => users.id, { onDelete: "set null" }),
    text: text(),
    /** Key in the private chat-photos bucket. */
    photoKey: text(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.orderId, table.makerUserId],
      foreignColumns: [orderChats.orderId, orderChats.makerUserId],
    }).onDelete("cascade"),
    index().on(table.orderId, table.makerUserId, table.createdAt),
  ],
);

/**
 * A customer's payment to one Maker for an order (a Stripe destination
 * charge). A release and a new Maker means a new row. Only the Stripe webhook
 * marks a payment as succeeded.
 */
export const orderPayments = snakeCase.table(
  "order_payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    makerUserId: text()
      .notNull()
      .references(() => makerProfiles.userId),
    /** The Maker's connected account when the payment was made. */
    stripeAccountId: text().notNull(),
    stripePaymentIntentId: text().unique(),
    /** Maker's total plus the service fee, in cents. */
    amountCents: integer().notNull(),
    /** The customer's service fee, in cents. */
    serviceFeeCents: integer().notNull(),
    /** What Tinkroo keeps of the Maker's total, in cents, as Stripe took it. */
    commissionCents: integer().notNull().default(0),
    /** The Maker's total, in cents. */
    quoteCents: integer().notNull(),
    currency: text().notNull().default("sgd"),
    method: text({
      enum: ["apple_pay", "google_pay", "card"],
    }).$type<PaymentMethod>(),
    status: text({
      enum: [
        "requires_payment",
        "processing",
        "succeeded",
        "canceled",
        "failed",
      ],
    })
      .notNull()
      .default("requires_payment"),
    paidAt: timestamp(),
    /** "R-20261215-0042" */
    receiptNumber: text(),
    refundedCents: integer().notNull().default(0),
    refundStatus: text({ enum: ["due", "pending", "succeeded", "failed"] }),
    stripeRefundId: text(),
    refundedAt: timestamp(),
    disputeStatus: text(),
    disputedAt: timestamp(),
    /** The Maker's share taken back for a lost dispute, in cents. */
    disputeReversedCents: integer().notNull().default(0),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp()
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index().on(table.orderId),
    /** At most one paid payment per order that isn't being refunded. */
    uniqueIndex("order_payments_one_paid_index")
      .on(table.orderId)
      .where(
        sql`${table.status} = 'succeeded' and ${table.refundStatus} is null`,
      ),
  ],
);

export const orderRelations = defineRelationsPart(
  {
    users,
    makerProfiles,
    orders,
    orderLines,
    orderLineFiles,
    orderCandidates,
    orderReleases,
    orderEvents,
    orderChats,
    orderChatMessages,
    orderPayments,
  },
  (r) => ({
    orders: {
      customer: r.one.users({
        from: r.orders.customerUserId,
        to: r.users.id,
        optional: false,
      }),
      maker: r.one.makerProfiles({
        from: r.orders.makerUserId,
        to: r.makerProfiles.userId,
      }),
      lines: r.many.orderLines({ from: r.orders.id, to: r.orderLines.orderId }),
      candidates: r.many.orderCandidates({
        from: r.orders.id,
        to: r.orderCandidates.orderId,
      }),
      releases: r.many.orderReleases({
        from: r.orders.id,
        to: r.orderReleases.orderId,
      }),
      events: r.many.orderEvents({
        from: r.orders.id,
        to: r.orderEvents.orderId,
      }),
      chats: r.many.orderChats({
        from: r.orders.id,
        to: r.orderChats.orderId,
      }),
      payments: r.many.orderPayments({
        from: r.orders.id,
        to: r.orderPayments.orderId,
      }),
    },
    orderLines: {
      order: r.one.orders({ from: r.orderLines.orderId, to: r.orders.id }),
      files: r.many.orderLineFiles({
        from: r.orderLines.id,
        to: r.orderLineFiles.lineId,
      }),
    },
    orderLineFiles: {
      line: r.one.orderLines({
        from: r.orderLineFiles.lineId,
        to: r.orderLines.id,
      }),
    },
    orderCandidates: {
      order: r.one.orders({
        from: r.orderCandidates.orderId,
        to: r.orders.id,
      }),
    },
    orderReleases: {
      order: r.one.orders({ from: r.orderReleases.orderId, to: r.orders.id }),
    },
    orderEvents: {
      order: r.one.orders({ from: r.orderEvents.orderId, to: r.orders.id }),
    },
    orderChats: {
      order: r.one.orders({ from: r.orderChats.orderId, to: r.orders.id }),
      messages: r.many.orderChatMessages({
        from: [r.orderChats.orderId, r.orderChats.makerUserId],
        to: [r.orderChatMessages.orderId, r.orderChatMessages.makerUserId],
      }),
    },
    orderChatMessages: {
      chat: r.one.orderChats({
        from: [r.orderChatMessages.orderId, r.orderChatMessages.makerUserId],
        to: [r.orderChats.orderId, r.orderChats.makerUserId],
      }),
    },
    orderPayments: {
      order: r.one.orders({ from: r.orderPayments.orderId, to: r.orders.id }),
    },
  }),
);
