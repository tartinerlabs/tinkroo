import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { db as postgres } from "@web/db";
import {
  makerPrinters,
  makerProfiles,
  makerStock,
} from "@web/db/schema/makers";
import { locatePostalCode } from "@web/lib/geocode";
import { type Payouts, payoutsFromRow } from "@web/lib/payouts";
import { and, eq } from "drizzle-orm";
import { AREAS, COLOURS, MATERIALS, PRINTER_MODELS } from "../catalogue";
import { MAX_TOTAL_CENTS } from "../limits";
import type { OwnerRow, PrinterRow } from "../orders/row-types";
import { printerName } from "../orders/rows";
import { areaFor } from "../postal";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import {
  deletePhotos,
  isUuid,
  PHOTO_BUCKET,
  PHOTO_LINK_SECONDS,
  photoError,
  photoStore,
  storePhotos,
} from "../storage";
import {
  type ActionResult,
  COLOUR_SYSTEMS,
  type MakerPrices,
  type MakerProfileInput,
  type MaterialId,
  NOZZLE_SIZES_MM,
  type OwnerOnboarding,
  type OwnerProfile,
  PRINTER_BRANDS,
  PRINTER_TECHNOLOGIES,
  type PrinterInput,
  type PrinterModel,
  type PrinterPhotos,
  SAVED_PHOTO,
} from "../types";
import {
  ensureMaker,
  loadMaker,
  makerRow,
  printerColumns,
  toOwners,
} from "./record";

/** "Ru Chern C." and "RC" from the account's name. */
function accountName(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return {
    name: last
      ? `${words.slice(0, -1).join(" ")} ${last[0].toUpperCase()}.`
      : (words[0] ?? ""),
    initials: ((words[0]?.[0] ?? "") + (last?.[0] ?? "")).toUpperCase(),
  };
}

export async function getOwnerProfile(): Promise<OwnerProfile> {
  const user = await signedInUser();
  const [m, customer] = await Promise.all([
    loadMaker(user.id),
    postgres.query.customerProfiles.findFirst({ where: { userId: user.id } }),
  ]);
  // Counts their collected orders, as customers see them
  const [o] = m ? await toOwners([m]) : [makerRow(user.id, m)];
  return {
    id: user.id,
    ...accountName(user.name),
    area: o.area ?? "",
    printer: o.printers[0] ? printerName(o.printers[0]) : "",
    printsDone: o.printsDone,
    acceptingJobs: o.acceptingJobs,
    postalCode: o.postalCode ?? "",
    savedPostalCode: customer?.postalCode ?? "",
    buildVolumeMm: o.printers[0] ? [...o.printers[0].buildVolumeMm] : [0, 0, 0],
    profile: o.profile && structuredClone(o.profile),
    // Photos only as SAVED_PHOTO; getPrinterPhotos has them for one printer
    printers: o.printers.map((p) => ({
      ...structuredClone(p),
      photos: {
        printer: p.photos?.printer ? SAVED_PHOTO : "",
        serial: p.photos?.serial ? SAVED_PHOTO : undefined,
        print: p.photos?.print ? SAVED_PHOTO : undefined,
      },
    })),
    makerSince: o.makerSince,
    stock: o.stock.map((s) => ({
      material: s.material,
      spools: s.spools,
      colours: s.colourIds.map((id) => COLOURS[id]),
    })),
    prices: o.prices && structuredClone(o.prices),
  };
}

/** One of the Maker's printers' photos, for its edit form. */
export async function getPrinterPhotos(
  printerId: string,
): Promise<PrinterPhotos | null> {
  if (!isUuid(printerId)) return null;
  const user = await signedInUser();
  const printer = await postgres.query.makerPrinters.findFirst({
    where: { id: printerId, makerUserId: user.id },
  });
  if (!printer) return null;
  // Short-lived links to the private photos, for the edit form to show
  const link = (key: string | null) =>
    key
      ? getSignedUrl(
          photoStore,
          new GetObjectCommand({ Bucket: PHOTO_BUCKET, Key: key }),
          { expiresIn: PHOTO_LINK_SECONDS },
        )
      : undefined;
  const [photo, serial, print] = await Promise.all([
    link(printer.printerPhotoKey),
    link(printer.serialPhotoKey),
    link(printer.printPhotoKey),
  ]);
  return { printer: photo ?? "", serial, print };
}

function onboarding(o: OwnerRow, payouts: Payouts): OwnerOnboarding {
  const profile =
    !!o.profile?.displayName &&
    !!o.profile.kind &&
    (o.profile.kind !== "business" || !!o.profile.uen);
  const printers =
    o.printers.length > 0 && o.printers.every((p) => !!p.photos?.printer);
  const filament = o.stock.some((s) => s.colourIds.length > 0);
  const pickup = !!o.postalCode && !!o.area;
  const prices = !!o.prices;
  const doneCount = [
    profile,
    printers,
    filament,
    pickup,
    prices,
    payouts.ready,
  ].filter(Boolean).length;
  return {
    profile,
    printers,
    filament,
    pickup,
    prices,
    payouts: payouts.ready,
    payoutsStarted: payouts.started,
    payoutsActionNeeded: payouts.actionNeeded,
    doneCount,
    canGoLive: doneCount === 6,
    acceptingJobs: o.acceptingJobs,
  };
}

/** Printers to choose from in setup, each with its build volume. */
export async function getPrinterModels(): Promise<PrinterModel[]> {
  return PRINTER_MODELS;
}

export async function getOnboarding(): Promise<OwnerOnboarding> {
  const user = await signedInUser();
  const maker = await loadMaker(user.id);
  return onboarding(makerRow(user.id, maker), payoutsFromRow(maker));
}

/** Highest single rate: S$ 1,000. */
const MAX_RATE_CENTS = 100_000;

export async function setAcceptingJobs(on: boolean): Promise<ActionResult> {
  const user = await signedInUser();
  const maker = await loadMaker(user.id);
  if (
    on &&
    !onboarding(makerRow(user.id, maker), payoutsFromRow(maker)).canGoLive
  )
    return fail(
      "invalid_state",
      "Finish your profile, printers, filament, pickup area, prices and payouts first.",
    );
  await ensureMaker(user.id);
  await postgres
    .update(makerProfiles)
    .set({ acceptingJobs: on })
    .where(eq(makerProfiles.userId, user.id));
  return ok;
}

/** Why a build volume isn't valid, if it isn't. */
function buildVolumeError(mm: readonly number[]) {
  if (mm.length !== 3 || !mm.every((v) => Number.isInteger(v) && v > 0))
    return "Enter all three sizes in millimetres.";
  if (mm.some((v) => v > 1000))
    return "That's larger than most printers. Check the number is in millimetres.";
  return undefined;
}

const DISPLAY_NAME_MAX = 60;
const HOURS_MAX = 120;

const MAX_PRINTERS = 20;

/**
 * Why a printer's photos can't be saved, if they can't. A photo already saved
 * on this printer is kept as it is when sent back unchanged.
 */
function printerPhotosError(
  photos: Partial<PrinterPhotos> | undefined,
  saved: PrinterPhotos | undefined,
) {
  if (!photos?.printer) return "Add a photo of your printer.";
  const keep = [saved?.printer, saved?.serial, saved?.print];
  for (const photo of [photos.printer, photos.serial, photos.print]) {
    if (!photo || keep.includes(photo)) continue;
    const error = photoError(photo);
    if (error) return error;
  }
  return undefined;
}

/**
 * The profile step of the declaration form. Customers see only the display
 * name, years of experience and opening hours.
 */
export async function saveMakerProfile(
  input: MakerProfileInput,
): Promise<ActionResult> {
  const user = await signedInUser();
  const displayName = input.displayName?.trim() ?? "";
  if (!displayName)
    return fail(
      "invalid_input",
      "Enter the name customers will see, or your company name.",
    );
  if (displayName.length > DISPLAY_NAME_MAX)
    return fail(
      "invalid_input",
      `Keep the name under ${DISPLAY_NAME_MAX} characters.`,
    );
  if (input.kind !== "individual" && input.kind !== "business")
    return fail(
      "invalid_input",
      "Choose whether you're an individual or a registered business.",
    );
  const uen = input.uen?.replace(/\s/g, "").toUpperCase();
  if (
    input.kind === "business" &&
    !(uen && /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{9,10}$/.test(uen))
  )
    return fail(
      "invalid_input",
      "Enter your business's UEN: 9 or 10 letters and numbers, like 201912345K.",
    );
  const years = input.yearsExperience;
  if (
    years !== undefined &&
    (!Number.isInteger(years) || years < 0 || years > 60)
  )
    return fail(
      "invalid_input",
      "Enter your years of experience as a whole number from 0 to 60.",
    );
  const hours = input.hours?.trim();
  if (hours && hours.length > HOURS_MAX)
    return fail(
      "invalid_input",
      `Keep your opening hours under ${HOURS_MAX} characters.`,
    );
  const phone = input.phone?.trim();
  if (
    phone &&
    !(
      /^\+?[\d\s-]+$/.test(phone) &&
      phone.replace(/\D/g, "").length >= 8 &&
      phone.replace(/\D/g, "").length <= 15
    )
  )
    return fail("invalid_input", "Enter a phone number, like 9123 4567.");
  await ensureMaker(user.id);
  await postgres
    .update(makerProfiles)
    .set({
      displayName,
      kind: input.kind,
      uen: input.kind === "business" ? uen : null,
      yearsExperience: years ?? null,
      hours: hours || null,
      phone: phone || null,
    })
    .where(eq(makerProfiles.userId, user.id));
  return ok;
}

/** Checks a printer from the form and tidies it into a row. */
function toPrinterRow(
  id: string,
  input: PrinterInput,
  saved?: PrinterRow,
): ActionResult<PrinterRow> {
  if (!PRINTER_BRANDS.includes(input.brand))
    return fail("invalid_input", "Choose your printer's brand.");
  const model = input.model?.trim() ?? "";
  if (!model || model.length > 60)
    return fail("invalid_input", "Enter your printer's model, like CORE One+.");
  const nickname = input.nickname?.trim();
  if (nickname && nickname.length > 40)
    return fail("invalid_input", "Keep the nickname under 40 characters.");
  if (!PRINTER_TECHNOLOGIES.includes(input.technology))
    return fail("invalid_input", "Choose how your printer prints.");
  const volumeError = buildVolumeError(input.buildVolumeMm ?? []);
  if (volumeError) return fail("invalid_input", volumeError);
  const nozzles =
    input.technology === "FDM" && input.nozzlesMm?.length
      ? [...new Set(input.nozzlesMm)].sort((a, b) => a - b)
      : undefined;
  if (
    nozzles?.some((mm) => !(NOZZLE_SIZES_MM as readonly number[]).includes(mm))
  )
    return fail("invalid_input", "Choose nozzle sizes from the list.");
  const multiColour = !!input.multiColour;
  if (
    multiColour &&
    input.colourSystem !== undefined &&
    !COLOUR_SYSTEMS.includes(input.colourSystem)
  )
    return fail("invalid_input", "Choose a colour system from the list.");
  if (
    multiColour &&
    input.maxColours !== undefined &&
    (!Number.isInteger(input.maxColours) ||
      input.maxColours < 2 ||
      input.maxColours > 16)
  )
    return fail(
      "invalid_input",
      "Enter how many colours it can print at once, from 2 to 16.",
    );
  const layers = input.layerHeightMm;
  if (
    layers &&
    !(
      layers.length === 2 &&
      layers.every((mm) => Number.isFinite(mm) && mm > 0 && mm <= 1) &&
      layers[0] <= layers[1]
    )
  )
    return fail(
      "invalid_input",
      "Enter layer heights in millimetres, smallest first, like 0.08 to 0.30.",
    );
  // SAVED_PHOTO keeps the photo saved in the same place
  const kept = (photo: string | undefined, savedPhoto: string | undefined) =>
    photo === SAVED_PHOTO ? savedPhoto : photo;
  const photos = {
    printer: kept(input.photos?.printer, saved?.photos?.printer) ?? "",
    serial: kept(input.photos?.serial, saved?.photos?.serial),
    print: kept(input.photos?.print, saved?.photos?.print),
  };
  const photoError = printerPhotosError(photos, saved?.photos);
  if (photoError) return fail("invalid_input", photoError);
  const [w, d, h] = input.buildVolumeMm;
  return {
    ok: true,
    data: {
      id,
      brand: input.brand,
      model,
      nickname: nickname || undefined,
      technology: input.technology,
      buildVolumeMm: [w, d, h],
      nozzlesMm: nozzles,
      multiColour,
      colourSystem: multiColour ? input.colourSystem : undefined,
      maxColours: multiColour ? input.maxColours : undefined,
      multiMaterial: input.multiMaterial,
      enclosed: input.enclosed,
      layerHeightMm: layers && [layers[0], layers[1]],
      photos: {
        printer: photos.printer,
        serial: photos.serial || undefined,
        print: photos.print || undefined,
      },
    },
  };
}

/** Adds one of the Maker's printers. Returns its id. */
export async function addPrinter(
  input: PrinterInput,
): Promise<ActionResult<{ id: string }>> {
  const user = await signedInUser();
  const owner = makerRow(user.id, await loadMaker(user.id));
  if (owner.printers.length >= MAX_PRINTERS)
    return fail("invalid_input", `You can add up to ${MAX_PRINTERS} printers.`);
  const result = toPrinterRow(crypto.randomUUID(), input);
  if (!result.ok) return result;
  const printer = result.data;
  printer.photos = await storePhotos(user.id, printer.id, printer.photos);
  await ensureMaker(user.id);
  await postgres.insert(makerPrinters).values({
    id: printer.id,
    makerUserId: user.id,
    ...printerColumns(printer),
  });
  return { ok: true, data: { id: printer.id } };
}

export async function updatePrinter(
  id: string,
  input: PrinterInput,
): Promise<ActionResult> {
  const user = await signedInUser();
  const owner = makerRow(user.id, await loadMaker(user.id));
  const saved = owner.printers.find((p) => p.id === id);
  if (!saved) return fail("not_found", "Printer not found.");
  const result = toPrinterRow(id, input, saved);
  if (!result.ok) return result;
  const printer = result.data;
  printer.photos = await storePhotos(user.id, id, printer.photos);
  await postgres
    .update(makerPrinters)
    .set(printerColumns(printer))
    .where(
      and(eq(makerPrinters.id, id), eq(makerPrinters.makerUserId, user.id)),
    );
  const kept = Object.values(printer.photos);
  await deletePhotos(
    Object.values(saved.photos).filter((key) => !kept.includes(key)),
  );
  return ok;
}

/** Removes a printer. The last one stays while new requests are on. */
export async function removePrinter(id: string): Promise<ActionResult> {
  const user = await signedInUser();
  const owner = makerRow(user.id, await loadMaker(user.id));
  const saved = owner.printers.find((p) => p.id === id);
  if (!saved) return fail("not_found", "Printer not found.");
  if (owner.printers.length === 1 && owner.acceptingJobs)
    return fail(
      "invalid_state",
      "You need at least one printer while you're taking requests. Add another printer first, or pause new requests.",
    );
  await postgres
    .delete(makerPrinters)
    .where(
      and(eq(makerPrinters.id, id), eq(makerPrinters.makerUserId, user.id)),
    );
  await deletePhotos(Object.values(saved.photos));
  return ok;
}

/** Colours in stock for one material; [] switches the material off. Spools stay unless given. */
export async function setMaterialStock(
  material: MaterialId,
  colourIds: string[],
  spools?: number,
): Promise<ActionResult> {
  const user = await signedInUser();
  await ensureMaker(user.id);
  return writeStock(user.id, material, colourIds, spools);
}

/** Saves one material's colours; spools stay as saved unless given. */
async function writeStock(
  userId: string,
  material: MaterialId,
  colourIds: string[],
  spools?: number,
): Promise<ActionResult> {
  if (!MATERIALS.some((m) => m.id === material))
    return fail("invalid_input", "Unknown material.");
  if (spools !== undefined && !Number.isInteger(spools))
    return fail("invalid_input", "Enter the spools as a whole number.");
  const ids = colourIds.filter((id) => Object.hasOwn(COLOURS, id));
  const count = spools === undefined ? undefined : Math.max(0, spools);
  await postgres
    .insert(makerStock)
    .values({
      makerUserId: userId,
      material,
      spools: count ?? 1,
      colourIds: ids,
    })
    .onConflictDoUpdate({
      target: [makerStock.makerUserId, makerStock.material],
      set: {
        colourIds: ids,
        ...(count === undefined ? {} : { spools: count }),
      },
    });
  return ok;
}

/** Onboarding: every material at once. Materials left out are switched off. */
export async function saveFilament(
  stock: { material: MaterialId; colourIds: string[]; spools?: number }[],
): Promise<ActionResult> {
  if (!stock.some((s) => s.colourIds.length > 0))
    return fail("invalid_input", "Choose at least one colour you have now.");
  if (stock.some((s) => !MATERIALS.some((m) => m.id === s.material)))
    return fail("invalid_input", "Unknown material.");
  if (stock.some((s) => s.spools !== undefined && !Number.isInteger(s.spools)))
    return fail("invalid_input", "Enter the spools as a whole number.");
  const user = await signedInUser();
  const owner = makerRow(user.id, await loadMaker(user.id));
  await ensureMaker(user.id);
  for (const s of owner.stock)
    if (!stock.some((x) => x.material === s.material))
      await writeStock(user.id, s.material, []);
  for (const s of stock)
    await writeStock(user.id, s.material, s.colourIds, s.spools);
  return ok;
}

/** Pickup postal code (6 digits). The area defaults to the one for that code. Never a street or unit. */
export async function updatePickupLocation(input: {
  postalCode: string;
  area?: string;
}): Promise<ActionResult<{ area: string }>> {
  const postalCode = input.postalCode.trim();
  const fromCode = areaFor(postalCode);
  if (!/^\d{6}$/.test(postalCode))
    return fail("invalid_input", "Enter a 6-digit postal code.");
  const user = await signedInUser();
  if (!(await locatePostalCode(postalCode)))
    return fail(
      "invalid_input",
      "We couldn't find that postal code. Check it and try again.",
    );
  const owner = makerRow(user.id, await loadMaker(user.id));
  // Unknown sector: keep the area the owner already has
  const area = input.area ?? fromCode ?? owner.area;
  if (!area || !AREAS.includes(area))
    return fail("invalid_input", "Choose an area from the list.");
  await ensureMaker(user.id);
  await postgres
    .update(makerProfiles)
    .set({ postalCode, area })
    .where(eq(makerProfiles.userId, user.id));
  return { ok: true, data: { area } };
}

/** The prices step. Every rate is required except bulk; per gram, every material in stock. */
export async function savePrices(prices: MakerPrices): Promise<ActionResult> {
  const user = await signedInUser();
  const owner = makerRow(user.id, await loadMaker(user.id));
  const rate = (cents: number) =>
    Number.isInteger(cents) && cents >= 0 && cents <= MAX_RATE_CENTS;
  if (
    ![
      prices.minOrderCents,
      prices.setupFeeCents,
      prices.longPrintPerHourCents,
      prices.multiColourPerModelCents,
    ].every(rate)
  )
    return fail("invalid_input", "Enter every price, from S$ 0 to S$ 1,000.");
  const stocked = owner.stock
    .filter((s) => s.colourIds.length > 0)
    .map((s) => s.material);
  const perGramCents: MakerPrices["perGramCents"] = {};
  for (const material of stocked) {
    const cents = prices.perGramCents[material];
    if (cents === undefined || !rate(cents) || cents === 0) {
      const name = MATERIALS.find((m) => m.id === material)?.name ?? material;
      return fail("invalid_input", `Enter your price per gram for ${name}.`);
    }
    perGramCents[material] = cents;
  }
  if (
    !Number.isInteger(prices.urgentPercent) ||
    prices.urgentPercent < 0 ||
    prices.urgentPercent > 200
  )
    return fail("invalid_input", "Enter an urgent extra from 0% to 200%.");
  const bulk = prices.bulk;
  if (
    bulk &&
    (!Number.isInteger(bulk.pieces) ||
      bulk.pieces < 2 ||
      bulk.pieces > 1000 ||
      !Number.isInteger(bulk.totalCents) ||
      bulk.totalCents <= 0 ||
      bulk.totalCents > MAX_TOTAL_CENTS)
  )
    return fail(
      "invalid_input",
      "For a bulk price, enter at least 2 pieces and a price.",
    );
  const saved: MakerPrices = {
    minOrderCents: prices.minOrderCents,
    setupFeeCents: prices.setupFeeCents,
    perGramCents,
    longPrintPerHourCents: prices.longPrintPerHourCents,
    multiColourPerModelCents: prices.multiColourPerModelCents,
    urgentPercent: prices.urgentPercent,
    bulk: bulk && { pieces: bulk.pieces, totalCents: bulk.totalCents },
  };
  await ensureMaker(user.id);
  await postgres
    .update(makerProfiles)
    .set({ prices: saved })
    .where(eq(makerProfiles.userId, user.id));
  return ok;
}
