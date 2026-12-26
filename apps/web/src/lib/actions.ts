"use server";

/**
 * Server Actions for every mutation. They call the data layer, then refresh the
 * current route. When the API lands, only `@/lib/data` changes; auth checks
 * (Better Auth session, owner capability) also belong here.
 */

import { serializeOrder } from "@web/app/dashboard/(customer)/orders/[id]/search-params";
import * as customerItems from "@web/lib/data/customer/items";
import * as makerSetup from "@web/lib/data/maker/setup";
import * as modelFiles from "@web/lib/data/model-files";
import * as chats from "@web/lib/data/orders/chat";
import * as customerOrders from "@web/lib/data/orders/customer-orders";
import * as jobs from "@web/lib/data/orders/jobs";
import * as notifications from "@web/lib/data/orders/notifications";
import * as payment from "@web/lib/data/orders/payment";
import * as requests from "@web/lib/data/orders/requests";
import * as send from "@web/lib/data/orders/send";

import * as postal from "@web/lib/data/postal";

import type {
  ActionResult,
  CustomerCartLine,
  CustomerModel,
  LocalCustomerItems,
  MakerPrices,
  MakerProfileInput,
  MaterialId,
  NewRequestLine,
  PrinterInput,
  Quote,
  RatingInput,
  ReportReason,
  UploadedFile,
} from "@web/lib/data/types";
import type { Route } from "next";
import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Refresh after every action, including failures: a failure usually means the
 * data changed underneath the page (accepted elsewhere, cancelled), so the page
 * should show the current state rather than keep offering the stale action.
 * refresh() is enough for uncached data: other routes fetch it fresh when
 * visited, and prefetched routes stay usable. Writes that change the cached
 * order options (the colours live Makers have) also update "order:options".
 */
async function done<T>(result: Promise<ActionResult<T>>) {
  const r = await result;
  refresh();
  return r;
}

/**
 * A redirect target the client sent: only a path on this site, else the
 * fallback. Parsing as a URL catches "//host", "/\host" and "/\t/host",
 * which browsers read as another site.
 */
function sitePath(path: string, fallback: Route): Route {
  const base = "http://site.invalid";
  if (!path.startsWith("/") || !URL.canParse(path, base)) return fallback;
  const url = new URL(path, base);
  return url.origin === base
    ? (`${url.pathname}${url.search}${url.hash}` as Route)
    : fallback;
}

// ---------- customer ----------

// Saved, the cart and the pickup postal code, kept in the account

export async function saveModelAction(
  model: CustomerModel & { savedAt?: string; photoKey?: string },
) {
  return done(customerItems.saveModel(model));
}

export async function unsaveModelAction(modelId: string) {
  return done(customerItems.unsaveModel(modelId));
}

export async function renameSavedModelAction(modelId: string, name: string) {
  return done(customerItems.renameSavedModel(modelId, name));
}

export async function upsertCartLineAction(
  line: Omit<CustomerCartLine, "model"> & { model: CustomerModel },
) {
  return done(customerItems.upsertCartLine(line));
}

/** A short-lived link to upload a model file straight to storage. */
export async function prepareModelUploadAction(file: {
  name: string;
  sizeBytes: number;
}) {
  return modelFiles.prepareModelUpload(file);
}

/** Logs a model file upload that failed, with storage's error code. */
export async function logModelUploadFailureAction(failure: {
  status: number;
  code?: string;
  sizeBytes: number;
}) {
  await modelFiles.logModelUploadFailure({
    status: Math.trunc(Number(failure.status)) || 0,
    code: failure.code?.slice(0, 100),
    sizeBytes: Math.trunc(Number(failure.sizeBytes)) || 0,
  });
}

export async function setCartLineFileAction(
  modelId: string,
  file: UploadedFile,
) {
  return done(customerItems.setCartLineFile(modelId, file));
}

/** A short-lived link to download one of the job's model files. */
export async function jobFileLinkAction(id: string, fileId: string) {
  return jobs.getJobFileLink(id, fileId);
}

export async function setCartQuantityAction(modelId: string, quantity: number) {
  return done(customerItems.setCartQuantity(modelId, quantity));
}

export async function removeCartLineAction(modelId: string) {
  return done(customerItems.removeCartLine(modelId));
}

export async function clearCartAction() {
  return done(customerItems.clearCart());
}

export async function setPickupPostalCodeAction(postalCode: string) {
  return done(postal.setPickupPostalCode(postalCode));
}

/** What this browser kept before Saved and the cart moved to the account. */
export async function mergeCustomerItemsAction(items: LocalCustomerItems) {
  return done(customerItems.mergeCustomerItems(items));
}

/** Pickup area for a postal code, or null if it isn't one we cover. Read only. */
export async function areaForPostalCodeAction(postalCode: string) {
  return postal.getAreaForPostalCode(postalCode);
}

/** Makers who can print a cart, or an expired or released order. Read only. */
export async function nearbyMakersAction(
  input: ({ orderId: string } | { lines: NewRequestLine[] }) & {
    postalCode: string;
  },
) {
  return send.listNearbyMakers(input);
}

export async function sendRequestAction(
  lines: NewRequestLine[],
  ownerIds: string[],
  postalCode: string,
) {
  return done(send.sendRequest({ lines, ownerIds, postalCode }));
}

export async function chooseMakersAgainAction(
  id: string,
  ownerIds: string[],
  postalCode: string,
) {
  const result = await done(send.chooseMakersAgain(id, ownerIds, postalCode));
  if (result.ok)
    redirect(
      serializeOrder(`/dashboard/orders/${encodeURIComponent(id)}`, {
        sent: true,
      }),
    );
  return result;
}

export async function cancelOrderAction(id: string) {
  return done(customerOrders.cancelOrder(id));
}

export async function startPaymentAction(id: string) {
  return done(payment.startPayment(id));
}

export async function confirmPaymentAction(id: string) {
  return done(payment.confirmPayment(id));
}

export async function declinePriceAction(id: string) {
  return done(payment.declinePrice(id));
}

export async function rateOrderAction(id: string, input: RatingInput) {
  return done(customerOrders.rateOrder(id, input));
}

export async function reportProblemAction(
  id: string,
  reason: ReportReason,
  details?: string,
) {
  return done(customerOrders.reportProblem(id, reason, details));
}

export async function sendOrderMessageAction(
  id: string,
  text: string,
  photo?: string,
) {
  return done(chats.sendOrderMessage(id, text, photo));
}

/**
 * Marks the Maker's messages read once the customer has the chat open. No
 * refresh: the open chat keeps its "new" divider until the next one.
 */
export async function markOrderChatReadAction(id: string) {
  return chats.markOrderChatRead(id);
}

export async function markNotificationsReadAction() {
  return done(notifications.markNotificationsRead());
}

export async function confirmCollectedAction(id: string) {
  return done(customerOrders.confirmCollected(id));
}

// ---------- owner: requests ----------

export async function acceptRequestAction(
  id: string,
  readyOn: string,
  quote: Quote,
) {
  return done(requests.acceptRequest(id, readyOn, quote));
}

/** With `next`, goes there after declining. */
export async function declineRequestAction(
  id: string,
  reason?: string,
  next?: string,
) {
  const result = await done(requests.declineRequest(id, reason));
  if (result.ok && next !== undefined)
    redirect(sitePath(next, "/maker/requests"));
  return result;
}

export async function undoDeclineRequestAction(id: string) {
  return done(requests.undoDeclineRequest(id));
}

export async function dismissRequestAction(id: string) {
  return done(requests.dismissRequest(id));
}

// ---------- owner: jobs ----------

export async function startPrintingAction(id: string) {
  return done(jobs.startPrinting(id));
}

export async function setLinePrintedAction(
  id: string,
  lineId: string,
  printed: boolean,
) {
  return done(jobs.setLinePrinted(id, lineId, printed));
}

export async function markReadyAction(id: string, window: string) {
  return done(jobs.markReady(id, window));
}

export async function changePickupWindowAction(id: string, window: string) {
  return done(jobs.changePickupWindow(id, window));
}

export async function confirmHandoverAction(id: string, code: string) {
  return done(jobs.confirmHandover(id, code));
}

export async function releaseJobAction(id: string, reason: string) {
  return done(jobs.releaseJob(id, reason));
}

export async function sendChatMessageAction(
  id: string,
  text: string,
  photo?: string,
) {
  return done(chats.sendChatMessage(id, text, photo));
}

/**
 * Marks the customer's messages read once the Maker has the chat open. No
 * refresh: the open chat keeps its "new" divider until the next one.
 */
export async function markJobChatReadAction(id: string) {
  return chats.markJobChatRead(id);
}

// ---------- owner: profile and onboarding ----------

/** With `next`, goes there after saving. */
export async function setAcceptingJobsAction(on: boolean, next?: string) {
  const result = await done(makerSetup.setAcceptingJobs(on));
  updateTag("order:options");
  if (result.ok && next !== undefined)
    redirect(sitePath(next, "/maker/requests"));
  return result;
}

/** Onboarding steps go to `next` once saved. */
export async function saveMakerProfileAction(
  input: MakerProfileInput,
  next: string,
) {
  const result = await done(makerSetup.saveMakerProfile(input));
  if (result.ok) redirect(sitePath(next, "/maker/onboarding"));
  return result;
}

export async function addPrinterAction(input: PrinterInput) {
  return done(makerSetup.addPrinter(input));
}

export async function updatePrinterAction(id: string, input: PrinterInput) {
  return done(makerSetup.updatePrinter(id, input));
}

export async function removePrinterAction(id: string) {
  return done(makerSetup.removePrinter(id));
}

export async function setMaterialStockAction(
  material: MaterialId,
  colourIds: string[],
  spools?: number,
) {
  const result = await done(
    makerSetup.setMaterialStock(material, colourIds, spools),
  );
  updateTag("order:options");
  return result;
}

export async function saveFilamentAction(
  stock: { material: MaterialId; colourIds: string[]; spools?: number }[],
  next: string,
) {
  const result = await done(makerSetup.saveFilament(stock));
  updateTag("order:options");
  if (result.ok) redirect(sitePath(next, "/maker/onboarding"));
  return result;
}

/** With `next` (onboarding), goes there once saved. */
export async function updatePickupLocationAction(
  input: {
    postalCode: string;
    area?: string;
  },
  next?: string,
) {
  const result = await done(makerSetup.updatePickupLocation(input));
  if (result.ok && next !== undefined)
    redirect(sitePath(next, "/maker/onboarding"));
  return result;
}

export async function savePricesAction(prices: MakerPrices, next: string) {
  const result = await done(makerSetup.savePrices(prices));
  if (result.ok) redirect(sitePath(next, "/maker/onboarding"));
  return result;
}
