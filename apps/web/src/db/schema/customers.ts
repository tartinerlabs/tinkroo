import { defineRelationsPart } from "drizzle-orm";
import {
  integer,
  primaryKey,
  real,
  snakeCase,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { MATERIAL_IDS } from "../../lib/data/types";
import { users } from "./auth";

export const customerProfiles = snakeCase.table("customer_profiles", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Used only to work out distance to owners; never shown to them. */
  postalCode: text(),
  /** When they last opened their notifications. */
  notificationsReadAt: timestamp(),
  createdAt: timestamp().notNull().defaultNow(),
  updatedAt: timestamp()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

/** A model the customer saved: from a link, so only its name, site and link. */
export const customerSavedModels = snakeCase.table(
  "customer_saved_models",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** "printables:12345", the same id the app and web build from the link. */
    modelId: text().notNull(),
    name: text().notNull(),
    /** "Printables", "MakerWorld", … */
    source: text().notNull(),
    url: text(),
    /** Tile colour when there is no photo. */
    hex: text().notNull(),
    /** The customer's own photo for it, in a private bucket. */
    imageKey: text(),
    /** Known only for models saved from a file, which stays on the device. */
    sizeMm: integer().array(),
    fileCount: integer(),
    /** Newest first. Undo puts the row back with its old time, so it returns to its place. */
    savedAt: timestamp().notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.modelId] })],
);

/** One cart line. Copies the model, so the line survives it leaving Saved. */
export const customerCartLines = snakeCase.table(
  "customer_cart_lines",
  {
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    modelId: text().notNull(),
    name: text().notNull(),
    source: text().notNull(),
    url: text(),
    hex: text().notNull(),
    sizeMm: integer().array(),
    fileCount: integer(),
    material: text({ enum: MATERIAL_IDS }).notNull(),
    colourId: text().notNull(),
    /** 1–20, checked by the API. */
    quantity: integer().notNull(),
    note: text(),
    /** The uploaded model file, in the private model-files bucket. Unset until added. */
    fileKey: text(),
    fileName: text(),
    fileSizeBytes: integer(),
    /**
     * Measuring the file in the line's material, for price estimates. Unset
     * with no file. A run only saves when the file and material still match.
     */
    measureState: text({ enum: ["measuring", "done", "failed"] }),
    /** One piece, as measured. Set only when done. */
    gramsEach: real(),
    minutesEach: real(),
    addedAt: timestamp().notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.modelId] })],
);

export const customerRelations = defineRelationsPart(
  { users, customerProfiles, customerSavedModels, customerCartLines },
  (r) => ({
    customerProfiles: {
      user: r.one.users({
        from: r.customerProfiles.userId,
        to: r.users.id,
      }),
    },
    customerSavedModels: {
      user: r.one.users({
        from: r.customerSavedModels.userId,
        to: r.users.id,
      }),
    },
    customerCartLines: {
      user: r.one.users({
        from: r.customerCartLines.userId,
        to: r.users.id,
      }),
    },
  }),
);
