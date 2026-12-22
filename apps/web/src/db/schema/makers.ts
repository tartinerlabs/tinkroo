import { defineRelationsPart } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  primaryKey,
  real,
  snakeCase,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { MakerPrices } from "../../lib/data/types";
import {
  COLOUR_SYSTEMS,
  MATERIAL_IDS,
  PRINTER_BRANDS,
  PRINTER_TECHNOLOGIES,
} from "../../lib/data/types";
import { users } from "./auth";

/**
 * A row here means the user is also a Maker. Made on their first setup save;
 * each setup step fills its own columns.
 */
export const makerProfiles = snakeCase.table("maker_profiles", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Unset until the profile step is saved. Customers see it. */
  displayName: text(),
  kind: text({ enum: ["individual", "business"] }),
  /** Registered businesses only. Private to Tinkroo. */
  uen: text(),
  /** Customers see it. */
  yearsExperience: integer(),
  /** Customers see it. */
  hours: text(),
  /** Private to Tinkroo. */
  phone: text(),
  /** Shown to the customer only after this Maker accepts their order. */
  postalCode: text(),
  /** Shown to customers while they pick Makers. */
  area: text(),
  /** Unset until the prices step is saved. */
  prices: jsonb().$type<MakerPrices>(),
  acceptingJobs: boolean().notNull().default(false),
  emailAlerts: boolean().notNull().default(true),
  /** On a break: hidden from customers until then. */
  breakUntil: timestamp(),
  /** Hidden from customers while this many jobs are open. Unset for no limit. */
  maxJobs: integer(),
  /** Only offered requests from customers this near. Unset for any distance. */
  requestMaxKm: integer(),
  /** Only offered requests estimated at this much or more, in cents. */
  requestMinCents: integer(),
  /** Only offered requests with this many pieces or fewer. */
  requestMaxPieces: integer(),
  /** Posted in the chat when they accept. */
  firstMessage: text(),
  /** Days the ready date starts at when accepting. */
  usualDays: integer(),
  suspendedAt: timestamp(),
  suspendedReason: text(),
  /** The Maker's Stripe connected account (Accounts v2). Set only by the server. */
  stripeAccountId: text().unique(),
  /**
   * `configuration.recipient.capabilities.stripe_balance.stripe_transfers.status`
   * as last read from Stripe. Only `active` can be paid.
   */
  payoutsStatus: text({
    enum: ["active", "pending", "restricted", "rejected", "unsupported"],
  }),
  /** Stripe is waiting on the Maker for details (send them back to onboarding). */
  payoutsActionNeeded: boolean().notNull().default(false),
  payoutsSyncedAt: timestamp(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** A Maker's printers. Photos are keys in the private printer-photos bucket. */
export const makerPrinters = snakeCase.table("maker_printers", {
  id: uuid().primaryKey().defaultRandom(),
  makerUserId: text()
    .notNull()
    .references(() => makerProfiles.userId, { onDelete: "cascade" }),
  brand: text({ enum: PRINTER_BRANDS }).notNull(),
  model: text().notNull(),
  nickname: text(),
  technology: text({ enum: PRINTER_TECHNOLOGIES }).notNull(),
  buildWidthMm: integer().notNull(),
  buildDepthMm: integer().notNull(),
  buildHeightMm: integer().notNull(),
  nozzlesMm: real().array(),
  multiColour: boolean().notNull(),
  colourSystem: text({ enum: COLOUR_SYSTEMS }),
  maxColours: integer(),
  multiMaterial: boolean(),
  enclosed: boolean(),
  layerHeightMinMm: real(),
  layerHeightMaxMm: real(),
  printerPhotoKey: text().notNull(),
  serialPhotoKey: text(),
  printPhotoKey: text(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** One row per material a Maker has set; no colours means switched off. */
export const makerStock = snakeCase.table(
  "maker_stock",
  {
    makerUserId: text()
      .notNull()
      .references(() => makerProfiles.userId, { onDelete: "cascade" }),
    material: text({ enum: MATERIAL_IDS }).notNull(),
    spools: integer().notNull().default(1),
    colourIds: text().array().notNull(),
  },
  (table) => [primaryKey({ columns: [table.makerUserId, table.material] })],
);

export const makerRelations = defineRelationsPart(
  { users, makerProfiles, makerPrinters, makerStock },
  (r) => ({
    makerProfiles: {
      user: r.one.users({
        from: r.makerProfiles.userId,
        to: r.users.id,
      }),
      printers: r.many.makerPrinters({
        from: r.makerProfiles.userId,
        to: r.makerPrinters.makerUserId,
      }),
      stock: r.many.makerStock({
        from: r.makerProfiles.userId,
        to: r.makerStock.makerUserId,
      }),
    },
    makerPrinters: {
      maker: r.one.makerProfiles({
        from: r.makerPrinters.makerUserId,
        to: r.makerProfiles.userId,
      }),
    },
    makerStock: {
      maker: r.one.makerProfiles({
        from: r.makerStock.makerUserId,
        to: r.makerProfiles.userId,
      }),
    },
  }),
);
