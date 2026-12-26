import "server-only";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { db as postgres } from "@web/db";
import { users } from "@web/db/schema/auth";
import {
  customerCartLines,
  customerProfiles,
  customerSavedModels,
} from "@web/db/schema/customers";
import { measureCartLine } from "@web/workflows/measure-cart-line";
import { and, eq, isNull } from "drizzle-orm";
import { start } from "workflow/api";
import { COLOURS, MATERIALS } from "../catalogue";
import {
  CART_LINES_MAX,
  CART_QTY_MAX,
  LINE_NOTE_MAX,
  MODEL_NAME_MAX,
} from "../limits";
import { uploadedFile } from "../model-files";
import { areaFor } from "../postal";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import {
  photoError,
  photoStore,
  SAVED_PHOTO_BUCKET,
  savedPhotoLink,
  savedPhotoPrefix,
  storeSavedPhoto,
} from "../storage";
import type {
  ActionResult,
  CustomerCartLine,
  CustomerItems,
  CustomerModel,
  LocalCustomerItems,
  MaterialId,
  UploadedFile,
} from "../types";
import { lineMeasure } from "./measures";

const MODEL_LINK =
  /^https:\/\/(?:www\.printables\.com|makerworld\.com|www\.thingiverse\.com)\//;

/** A model page on a site we take links from, and no longer than the app sends. */
export const isModelLink = (url: string) =>
  url.length <= 2000 && MODEL_LINK.test(url);

/** The model's columns, checked and tidied, or why it can't be kept. */
function modelColumns(
  m: CustomerModel,
): { error: string } | { columns: CustomerModel } {
  const name = m.name.trim().slice(0, MODEL_NAME_MAX).trim();
  if (!m.id || m.id.length > 200)
    return { error: "This model can't be saved." };
  if (!name) return { error: "Give the model a name." };
  if (!m.source.trim() || m.source.length > 200)
    return { error: "This model can't be saved." };
  if (m.url && !isModelLink(m.url))
    return {
      error: "Use a link from Printables, MakerWorld or Thingiverse.",
    };
  if (!/^#[0-9a-f]{6}$/i.test(m.hex))
    return { error: "This model can't be saved." };
  const sizeMm = m.sizeMm?.map((n) => Math.round(n));
  if (sizeMm && (sizeMm.length !== 3 || sizeMm.some((n) => !(n > 0))))
    return { error: "This model's size isn't right." };
  if (
    m.fileCount !== undefined &&
    !(Number.isInteger(m.fileCount) && m.fileCount >= 0)
  )
    return { error: "This model can't be saved." };
  return {
    columns: {
      id: m.id,
      name,
      source: m.source.trim(),
      url: m.url,
      hex: m.hex,
      sizeMm: sizeMm as CustomerModel["sizeMm"],
      fileCount: m.fileCount,
    },
  };
}

const toModelRow = (c: CustomerModel) => ({
  modelId: c.id,
  name: c.name,
  source: c.source,
  url: c.url ?? null,
  hex: c.hex,
  sizeMm: c.sizeMm ?? null,
  fileCount: c.fileCount ?? null,
});

function fromModelRow(row: {
  modelId: string;
  name: string;
  source: string;
  url: string | null;
  hex: string;
  sizeMm: number[] | null;
  fileCount: number | null;
}): CustomerModel {
  return {
    id: row.modelId,
    name: row.name,
    source: row.source,
    url: row.url ?? undefined,
    hex: row.hex,
    sizeMm: (row.sizeMm as CustomerModel["sizeMm"]) ?? undefined,
    fileCount: row.fileCount ?? undefined,
  };
}

/** Why a cart line can't be kept or sent, if it can't. */
export function cartLineError(line: Omit<CustomerCartLine, "model">) {
  if (!MATERIALS.some((m) => m.id === line.material))
    return "Pick one of the materials on offer.";
  if (!Object.hasOwn(COLOURS, line.colourId))
    return "Pick one of the colours on offer.";
  if (
    !Number.isInteger(line.quantity) ||
    line.quantity < 1 ||
    line.quantity > CART_QTY_MAX
  )
    return `Choose 1 to ${CART_QTY_MAX} of each model.`;
  if (line.note && line.note.length > LINE_NOTE_MAX)
    return `Keep the note to ${LINE_NOTE_MAX} characters.`;
  return undefined;
}

/** The signed-in customer's Saved, cart and pickup postal code. */
export async function getCustomerItems(): Promise<CustomerItems> {
  const user = await signedInUser();
  const [saved, cart, profile] = await Promise.all([
    postgres.query.customerSavedModels.findMany({
      where: { userId: user.id },
      orderBy: { savedAt: "desc" },
    }),
    postgres.query.customerCartLines.findMany({
      where: { userId: user.id },
      orderBy: { addedAt: "asc" },
    }),
    postgres.query.customerProfiles.findFirst({ where: { userId: user.id } }),
  ]);
  const images = new Map(
    await Promise.all(
      saved
        .filter((row) => row.imageKey)
        .map(
          async (row) =>
            [
              row.modelId,
              await savedPhotoLink(row.imageKey as string),
            ] as const,
        ),
    ),
  );
  const area = profile?.postalCode ? areaFor(profile.postalCode) : null;
  return {
    saved: saved.map((row) => ({
      ...fromModelRow(row),
      image: images.get(row.modelId),
      photoKey: row.imageKey ?? undefined,
      savedAt: row.savedAt.toISOString(),
    })),
    cart: cart.map((row) => ({
      model: { ...fromModelRow(row), image: images.get(row.modelId) },
      material: row.material,
      colourId: row.colourId,
      quantity: row.quantity,
      note: row.note ?? undefined,
      file:
        row.fileKey && row.fileName && row.fileSizeBytes
          ? {
              key: row.fileKey,
              name: row.fileName,
              sizeBytes: row.fileSizeBytes,
            }
          : undefined,
      measure: lineMeasure(row),
    })),
    pickup:
      profile?.postalCode && area
        ? { postalCode: profile.postalCode, area }
        : undefined,
  };
}

/**
 * Adds a model to Saved. Nothing changes when it's already there. Undo passes
 * back the time and photo it had, so it returns to its place as it was.
 */
export async function saveModel(
  model: CustomerModel & { savedAt?: string; photoKey?: string },
): Promise<ActionResult> {
  const user = await signedInUser();
  const checked = modelColumns(model);
  if ("error" in checked) return fail("invalid_input", checked.error);
  const savedAt = model.savedAt ? new Date(model.savedAt) : new Date();
  if (Number.isNaN(savedAt.getTime()) || savedAt > new Date())
    return fail("invalid_input", "This model can't be saved.");
  const photoKey =
    model.photoKey?.startsWith(savedPhotoPrefix(user.id)) &&
    !model.photoKey.includes("..") &&
    model.photoKey.length <= 500
      ? model.photoKey
      : null;
  await postgres
    .insert(customerSavedModels)
    .values({
      userId: user.id,
      ...toModelRow(checked.columns),
      imageKey: photoKey,
      savedAt,
    })
    .onConflictDoNothing();
  return ok;
}

/**
 * Removes a model from Saved. Its photo is kept, so Undo can bring it back;
 * a model left removed leaves a stray photo for a later clean-up.
 */
export async function unsaveModel(modelId: string): Promise<ActionResult> {
  const user = await signedInUser();
  await postgres
    .delete(customerSavedModels)
    .where(
      and(
        eq(customerSavedModels.userId, user.id),
        eq(customerSavedModels.modelId, modelId),
      ),
    );
  return ok;
}

export async function renameSavedModel(
  modelId: string,
  name: string,
): Promise<ActionResult> {
  const user = await signedInUser();
  const next = name.trim().slice(0, MODEL_NAME_MAX).trim();
  if (!next) return fail("invalid_input", "Give the model a name.");
  await postgres
    .update(customerSavedModels)
    .set({ name: next })
    .where(
      and(
        eq(customerSavedModels.userId, user.id),
        eq(customerSavedModels.modelId, modelId),
      ),
    );
  return ok;
}

/** Sets the customer's own photo (an image data URL) of a saved model. */
export async function setSavedModelPhoto(
  modelId: string,
  photo: string,
): Promise<ActionResult<{ image: string }>> {
  const user = await signedInUser();
  const badPhoto = photoError(photo);
  if (badPhoto) return fail("invalid_input", badPhoto);
  const row = await postgres.query.customerSavedModels.findFirst({
    where: { userId: user.id, modelId },
  });
  if (!row) return fail("not_found", "This model isn't in Saved any more.");
  const key = await storeSavedPhoto(user.id, photo);
  await postgres
    .update(customerSavedModels)
    .set({ imageKey: key })
    .where(
      and(
        eq(customerSavedModels.userId, user.id),
        eq(customerSavedModels.modelId, modelId),
      ),
    );
  if (row.imageKey)
    await photoStore
      .send(
        new DeleteObjectCommand({
          Bucket: SAVED_PHOTO_BUCKET,
          Key: row.imageKey,
        }),
      )
      .catch(() => {});
  return { ok: true, data: { image: await savedPhotoLink(key) } };
}

/** Adds a line to the cart, or replaces the line for the same model. */
export async function upsertCartLine(
  line: Omit<CustomerCartLine, "model"> & { model: CustomerModel },
): Promise<ActionResult> {
  const user = await signedInUser();
  const checked = modelColumns(line.model);
  if ("error" in checked) return fail("invalid_input", checked.error);
  const error = cartLineError(line);
  if (error) return fail("invalid_input", error);
  const file = line.file && (await uploadedFile(user.id, line.file));
  if (line.file && !file)
    return fail(
      "invalid_input",
      "Your model file didn't upload. Choose it again.",
    );
  const before = await postgres.query.customerCartLines.findFirst({
    where: { userId: user.id, modelId: checked.columns.id },
    columns: { fileKey: true, material: true },
  });
  if (
    !before &&
    (await postgres.$count(
      customerCartLines,
      eq(customerCartLines.userId, user.id),
    )) >= CART_LINES_MAX
  )
    return fail(
      "invalid_input",
      `Your cart is full. It holds up to ${CART_LINES_MAX} models.`,
    );
  // A line saved without a file keeps the one it has
  const fileKey = file?.key ?? before?.fileKey ?? undefined;
  const remeasure =
    fileKey !== undefined &&
    (fileKey !== before?.fileKey || line.material !== before.material);
  const values = {
    ...toModelRow(checked.columns),
    material: line.material,
    colourId: line.colourId,
    quantity: line.quantity,
    note: line.note?.trim() || null,
    ...(file && {
      fileKey: file.key,
      fileName: file.name,
      fileSizeBytes: file.sizeBytes,
    }),
    ...(remeasure && measuring),
  };
  await postgres
    .insert(customerCartLines)
    .values({ userId: user.id, ...values })
    .onConflictDoUpdate({
      target: [customerCartLines.userId, customerCartLines.modelId],
      set: values,
    });
  if (remeasure)
    await startMeasuring({
      userId: user.id,
      modelId: checked.columns.id,
      fileKey,
      material: line.material,
    });
  return ok;
}

/** Cart-line columns while a new file or material is being measured. */
const measuring = {
  measureState: "measuring",
  gramsEach: null,
  minutesEach: null,
} as const;

/**
 * Measures a cart line's file in its material, in the background. The line
 * says it couldn't be measured if the run can't start.
 */
async function startMeasuring(line: {
  userId: string;
  modelId: string;
  fileKey: string;
  material: MaterialId;
}) {
  try {
    await start(measureCartLine, [line]);
  } catch (error) {
    console.error("Couldn't start measuring a model file", error);
    await postgres
      .update(customerCartLines)
      .set({ measureState: "failed" })
      .where(
        and(
          eq(customerCartLines.userId, line.userId),
          eq(customerCartLines.modelId, line.modelId),
          eq(customerCartLines.fileKey, line.fileKey),
          eq(customerCartLines.material, line.material),
        ),
      );
  }
}

/** Adds the uploaded model file to a cart line, or replaces its file. */
export async function setCartLineFile(
  modelId: string,
  upload: UploadedFile,
): Promise<ActionResult<{ file: UploadedFile }>> {
  const user = await signedInUser();
  const file = await uploadedFile(user.id, upload);
  if (!file)
    return fail(
      "invalid_input",
      "Your model file didn't upload. Choose it again.",
    );
  const [line] = await postgres
    .update(customerCartLines)
    .set({
      fileKey: file.key,
      fileName: file.name,
      fileSizeBytes: file.sizeBytes,
      ...measuring,
    })
    .where(
      and(
        eq(customerCartLines.userId, user.id),
        eq(customerCartLines.modelId, modelId),
      ),
    )
    .returning({ material: customerCartLines.material });
  if (!line)
    return fail("not_found", "This model isn't in your cart any more.");
  await startMeasuring({
    userId: user.id,
    modelId,
    fileKey: file.key,
    material: line.material,
  });
  return { ok: true, data: { file } };
}

export async function setCartQuantity(
  modelId: string,
  quantity: number,
): Promise<ActionResult> {
  const user = await signedInUser();
  if (!Number.isInteger(quantity))
    return fail("invalid_input", `Choose 1 to ${CART_QTY_MAX} of each model.`);
  await postgres
    .update(customerCartLines)
    .set({ quantity: Math.max(1, Math.min(CART_QTY_MAX, quantity)) })
    .where(
      and(
        eq(customerCartLines.userId, user.id),
        eq(customerCartLines.modelId, modelId),
      ),
    );
  return ok;
}

export async function removeCartLine(modelId: string): Promise<ActionResult> {
  const user = await signedInUser();
  await postgres
    .delete(customerCartLines)
    .where(
      and(
        eq(customerCartLines.userId, user.id),
        eq(customerCartLines.modelId, modelId),
      ),
    );
  return ok;
}

export async function clearCart(): Promise<ActionResult> {
  const user = await signedInUser();
  await postgres
    .delete(customerCartLines)
    .where(eq(customerCartLines.userId, user.id));
  return ok;
}

/**
 * Merges what a device kept before logging in into the account, once. Models
 * and lines already in the account win, and so does its postal code. Items
 * that don't pass the checks are skipped rather than failing the merge.
 */
export async function mergeCustomerItems(
  items: LocalCustomerItems,
): Promise<ActionResult> {
  const user = await signedInUser();
  const now = Date.now();
  const saved = await Promise.all(
    items.saved.slice(0, 500).map(async (m) => {
      const checked = modelColumns(m);
      if ("error" in checked) return null;
      const at = m.savedAt ? new Date(m.savedAt).getTime() : now;
      const photo = m.photo && !photoError(m.photo) ? m.photo : undefined;
      return {
        userId: user.id,
        ...toModelRow(checked.columns),
        imageKey: photo ? await storeSavedPhoto(user.id, photo) : null,
        savedAt: new Date(Number.isNaN(at) || at > now ? now : at),
      };
    }),
  );
  const cart = items.cart.slice(0, 100).flatMap((line) => {
    const checked = modelColumns(line.model);
    if ("error" in checked || cartLineError(line)) return [];
    return [
      {
        userId: user.id,
        ...toModelRow(checked.columns),
        material: line.material,
        colourId: line.colourId,
        quantity: line.quantity,
        note: line.note?.trim() || null,
      },
    ];
  });
  const savedRows = saved.filter((row) => row !== null);
  await postgres.transaction(async (tx) => {
    // One merge at a time per account: two devices sending the same models in
    // a different order would otherwise wait on each other for ever
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, user.id))
      .for("no key update");
    if (savedRows.length > 0)
      await tx
        .insert(customerSavedModels)
        .values(savedRows)
        .onConflictDoNothing();
    if (cart.length > 0)
      await tx.insert(customerCartLines).values(cart).onConflictDoNothing();
    const code = items.postalCode?.trim();
    if (code && areaFor(code))
      await tx
        .insert(customerProfiles)
        .values({ userId: user.id, postalCode: code })
        .onConflictDoUpdate({
          target: customerProfiles.userId,
          set: { postalCode: code },
          setWhere: isNull(customerProfiles.postalCode),
        });
  });
  return ok;
}
