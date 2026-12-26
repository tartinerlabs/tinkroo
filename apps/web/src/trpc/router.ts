import * as customerItems from "@web/lib/data/customer/items";
import * as payoutsLink from "@web/lib/data/maker/payouts-link";
import * as makerSetup from "@web/lib/data/maker/setup";
import * as modelFiles from "@web/lib/data/model-files";
import * as orderOptions from "@web/lib/data/order-options";
import * as chats from "@web/lib/data/orders/chat";
import * as customerOrders from "@web/lib/data/orders/customer-orders";
import * as jobs from "@web/lib/data/orders/jobs";
import * as notifications from "@web/lib/data/orders/notifications";
import * as payment from "@web/lib/data/orders/payment";
import * as requests from "@web/lib/data/orders/requests";
import * as send from "@web/lib/data/orders/send";
import * as postal from "@web/lib/data/postal";
import * as pushTokens from "@web/lib/data/push-tokens";

import {
  COLOUR_SYSTEMS,
  type CustomerModel,
  MATERIAL_IDS,
  type MakerPrices,
  type MakerProfileInput,
  type NewRequestLine,
  PRINTER_BRANDS,
  PRINTER_TECHNOLOGIES,
  type PrinterInput,
  RATING_TAGS,
  REPORT_REASONS,
  type UploadedFile,
} from "@web/lib/data/types";
import { revalidateTag } from "next/cache";
import * as z from "zod";
import { protectedProcedure, publicProcedure, router } from "./init";
import { settingsRouter } from "./settings/router";

/*
 * Procedures for the Expo app. They call the same data layer as the web's
 * server actions, which reads the signed-in account from the request.
 */

const material = z.enum(MATERIAL_IDS);
const orderId = z.object({ id: z.string().min(1) });

const pushToken = z.object({
  token: z.string().regex(/^Expo(nent)?PushToken\[.+\]$/),
});

/** An uploaded model file; the data layer checks it is the customer's and its size. */
const uploadedFile = z.object({
  key: z.string().max(500),
  name: z.string().max(500),
  sizeBytes: z.number().int().nonnegative(),
}) satisfies z.ZodType<UploadedFile>;

const requestLine = z
  .object({
    name: z.string().trim().min(1).max(200),
    material,
    colourId: z.string().min(1),
    quantity: z.number().int().positive().max(20),
    sizeMm: z
      .tuple([
        z.number().positive(),
        z.number().positive(),
        z.number().positive(),
      ])
      .optional(),
    gramsEach: z.number().nonnegative().optional(),
    minutesEach: z.number().nonnegative().optional(),
    file: uploadedFile.optional(),
    /** A model page on Printables, MakerWorld or Thingiverse; nothing is fetched from it. */
    sourceUrl: z
      .url({
        protocol: /^https$/,
        hostname:
          /^(?:www\.printables\.com|makerworld\.com|www\.thingiverse\.com)$/,
      })
      .optional(),
    note: z.string().max(1000).optional(),
  })
  .refine((l) => l.sizeMm !== undefined || l.sourceUrl !== undefined, {
    message: "Send the size or the model link.",
  }) satisfies z.ZodType<NewRequestLine>;

/** Twice the cart's limit, as in the data layer. */
const requestLines = z.array(requestLine).min(1).max(200);

const ownerIds = z.array(z.string().min(1)).min(1);

/*
 * Maker setup. Shapes only: the data layer checks the values and returns
 * { ok: false, error } with a message to show, as it does for the web forms.
 */

const makerProfile = z.object({
  displayName: z.string(),
  kind: z.enum(["individual", "business"]),
  uen: z.string().optional(),
  yearsExperience: z.number().optional(),
  hours: z.string().optional(),
  phone: z.string().optional(),
}) satisfies z.ZodType<MakerProfileInput>;

/** An image data URL; the data layer checks the type and the 400 KB limit. */
const photo = z.string().max(1_000_000);

const printer = z.object({
  brand: z.enum(PRINTER_BRANDS),
  model: z.string(),
  nickname: z.string().optional(),
  technology: z.enum(PRINTER_TECHNOLOGIES),
  buildVolumeMm: z.tuple([z.number(), z.number(), z.number()]),
  nozzlesMm: z.array(z.number()).optional(),
  multiColour: z.boolean(),
  colourSystem: z.enum(COLOUR_SYSTEMS).optional(),
  maxColours: z.number().optional(),
  multiMaterial: z.boolean().optional(),
  enclosed: z.boolean().optional(),
  layerHeightMm: z.tuple([z.number(), z.number()]).optional(),
  photos: z.object({
    printer: photo,
    serial: photo.optional(),
    print: photo.optional(),
  }),
}) satisfies z.ZodType<PrinterInput>;

const prices = z.object({
  minOrderCents: z.number(),
  setupFeeCents: z.number(),
  perGramCents: z.partialRecord(material, z.number()),
  longPrintPerHourCents: z.number(),
  multiColourPerModelCents: z.number(),
  urgentPercent: z.number(),
  bulk: z.object({ pieces: z.number(), totalCents: z.number() }).optional(),
}) satisfies z.ZodType<MakerPrices>;

/** A pickup postal code, used only for distance. */
const postalCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/);

/** A model in Saved or the cart; the data layer checks the values. */
const customerModel = z.object({
  id: z.string().min(1).max(200),
  name: z.string().max(200),
  source: z.string().max(200),
  url: z.string().max(2000).optional(),
  hex: z.string(),
  sizeMm: z.tuple([z.number(), z.number(), z.number()]).optional(),
  fileCount: z.number().int().nonnegative().optional(),
}) satisfies z.ZodType<CustomerModel>;

const cartLine = z.object({
  model: customerModel,
  material,
  colourId: z.string().min(1),
  quantity: z.number().int(),
  note: z.string().max(1000).optional(),
  file: uploadedFile.optional(),
});

/** An image data URL; the data layer checks the type and the 400 KB limit. */
const modelPhoto = z.string().max(1_000_000);

const modelId = z.object({ modelId: z.string().min(1) });

export const appRouter = router({
  options: publicProcedure.query(() => orderOptions.getOrderOptions()),

  areaForPostalCode: protectedProcedure
    .input(z.object({ postalCode: z.string() }))
    .query(({ input }) => postal.getAreaForPostalCode(input.postalCode)),

  /**
   * Saved, the cart and the pickup postal code, kept in the account so the app
   * and the web show the same. Reads and writes only the signed-in account's.
   */
  customer: router({
    items: protectedProcedure.query(() => customerItems.getCustomerItems()),

    /** Undo passes back savedAt and photoKey, so the model returns as it was. */
    save: protectedProcedure
      .input(
        customerModel.extend({
          savedAt: z.iso.datetime().optional(),
          photoKey: z.string().max(500).optional(),
        }),
      )
      .mutation(({ input }) => customerItems.saveModel(input)),

    unsave: protectedProcedure
      .input(modelId)
      .mutation(({ input }) => customerItems.unsaveModel(input.modelId)),

    rename: protectedProcedure
      .input(modelId.extend({ name: z.string().max(200) }))
      .mutation(({ input }) =>
        customerItems.renameSavedModel(input.modelId, input.name),
      ),

    setPhoto: protectedProcedure
      .input(modelId.extend({ photo: modelPhoto }))
      .mutation(({ input }) =>
        customerItems.setSavedModelPhoto(input.modelId, input.photo),
      ),

    upsertLine: protectedProcedure
      .input(cartLine)
      .mutation(({ input }) => customerItems.upsertCartLine(input)),

    /** A short-lived link to upload a model file straight to storage. */
    prepareUpload: protectedProcedure
      .input(z.object({ name: z.string().max(500), sizeBytes: z.number() }))
      .mutation(({ input }) => modelFiles.prepareModelUpload(input)),

    /** Logs a model file upload that failed, with storage's error code. */
    logUploadFailure: protectedProcedure
      .input(
        z.object({
          status: z.number().int(),
          code: z.string().max(100).optional(),
          sizeBytes: z.number().int(),
        }),
      )
      .mutation(({ input }) => modelFiles.logModelUploadFailure(input)),

    /** Adds an uploaded model file to a cart line. */
    setLineFile: protectedProcedure
      .input(modelId.extend({ file: uploadedFile }))
      .mutation(({ input }) =>
        customerItems.setCartLineFile(input.modelId, input.file),
      ),

    setQuantity: protectedProcedure
      .input(modelId.extend({ quantity: z.number().int() }))
      .mutation(({ input }) =>
        customerItems.setCartQuantity(input.modelId, input.quantity),
      ),

    removeLine: protectedProcedure
      .input(modelId)
      .mutation(({ input }) => customerItems.removeCartLine(input.modelId)),

    clearCart: protectedProcedure.mutation(() => customerItems.clearCart()),

    setPostalCode: protectedProcedure
      .input(z.object({ postalCode }))
      .mutation(({ input }) => postal.setPickupPostalCode(input.postalCode)),

    /** What the phone kept before logging in, merged into the account once. */
    merge: protectedProcedure
      .input(
        z.object({
          saved: z
            .array(
              customerModel.extend({
                photo: modelPhoto.optional(),
                savedAt: z.string().optional(),
              }),
            )
            .max(500),
          cart: z.array(cartLine).max(100),
          postalCode: z.string().optional(),
        }),
      )
      .mutation(({ input }) => customerItems.mergeCustomerItems(input)),
  }),

  makers: router({
    /** Owners who can print a cart, or an expired or released order. */
    nearby: protectedProcedure
      .input(
        z.union([
          z.object({ orderId: z.string().min(1), postalCode }),
          z.object({ lines: requestLines, postalCode }),
        ]),
      )
      .query(({ input }) => send.listNearbyMakers(input)),

    /** One Maker's profile as customers see it. */
    byId: protectedProcedure
      .input(
        z.object({ id: z.string().min(1), postalCode: postalCode.optional() }),
      )
      .query(({ input }) => send.getMaker(input.id, input.postalCode)),
  }),

  /**
   * The Maker side in the app: setup, requests and jobs, as on the web.
   * The data layer reads the signed-in account from the request, so each
   * account sees and changes only its own setup, requests and jobs.
   */
  maker: router({
    /** Open requests and jobs still running, for the tab badge. */
    counts: protectedProcedure.query(() => jobs.getOwnerNavCounts()),

    /** Open requests, plus "accepted by someone else" cards not yet dismissed. */
    requests: protectedProcedure.query(() => requests.listRequests()),

    /** One request in any state, with the days the Maker can pick when accepting. */
    request: protectedProcedure.input(orderId).query(async ({ input }) => {
      const [request, readyOn] = await Promise.all([
        requests.getRequest(input.id),
        requests.getReadyOnOptions(input.id),
      ]);
      return request && { request, readyOn };
    }),

    acceptRequest: protectedProcedure
      .input(
        orderId.extend({
          readyOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          quote: z.object({
            totalCents: z.number().int(),
            note: z.string().trim().max(300).optional(),
          }),
        }),
      )
      .mutation(({ input }) =>
        requests.acceptRequest(input.id, input.readyOn, input.quote),
      ),

    declineRequest: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => requests.declineRequest(input.id)),

    undoDeclineRequest: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => requests.undoDeclineRequest(input.id)),

    dismissRequest: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => requests.dismissRequest(input.id)),

    /** Jobs grouped Ready, Printing, Accepted, Collected, Released or cancelled. */
    jobs: protectedProcedure.query(() => jobs.listMyJobs()),

    /** One job, with the pickup windows the Maker can offer. */
    job: protectedProcedure.input(orderId).query(async ({ input }) => {
      const [job, windows] = await Promise.all([
        jobs.getJob(input.id),
        jobs.getPickupWindowOptions(),
      ]);
      return job && { job, windows };
    }),

    /** A short-lived link to download one of the job's model files. */
    fileLink: protectedProcedure
      .input(orderId.extend({ fileId: z.string() }))
      .mutation(({ input }) => jobs.getJobFileLink(input.id, input.fileId)),

    startPrinting: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => jobs.startPrinting(input.id)),

    setLinePrinted: protectedProcedure
      .input(
        orderId.extend({ lineId: z.string().min(1), printed: z.boolean() }),
      )
      .mutation(({ input }) =>
        jobs.setLinePrinted(input.id, input.lineId, input.printed),
      ),

    markReady: protectedProcedure
      .input(orderId.extend({ window: z.string().min(1) }))
      .mutation(({ input }) => jobs.markReady(input.id, input.window)),

    changePickupWindow: protectedProcedure
      .input(orderId.extend({ window: z.string().min(1) }))
      .mutation(({ input }) => jobs.changePickupWindow(input.id, input.window)),

    /** The Maker types the customer's 4-digit code; the server compares it. */
    confirmHandover: protectedProcedure
      .input(orderId.extend({ code: z.string() }))
      .mutation(({ input }) => jobs.confirmHandover(input.id, input.code)),

    releaseJob: protectedProcedure
      .input(orderId.extend({ reason: z.string().trim().min(1).max(300) }))
      .mutation(({ input }) => jobs.releaseJob(input.id, input.reason)),

    /** The chat with the job's customer. Opening it marks their messages read. */
    jobChat: protectedProcedure.input(orderId).query(async ({ input }) => {
      const chat = await chats.getJobChat(input.id);
      // A request, not a render: the app relies on this to mark them read
      if (chat) await chats.markJobChatRead(input.id);
      return chat;
    }),

    /** Text, a photo (an image data URL), or both. */
    sendJobMessage: protectedProcedure
      .input(
        orderId
          .extend({
            text: z.string().trim().max(2000).optional(),
            photo: photo.optional(),
          })
          .refine((m) => !!m.text || !!m.photo, {
            message: "Write a message or add a photo.",
          }),
      )
      .mutation(({ input }) =>
        chats.sendChatMessage(input.id, input.text ?? "", input.photo),
      ),

    /** Everything the setup steps show, as the web's /maker/onboarding reads it. Saved photos come as SAVED_PHOTO. */
    setup: protectedProcedure.query(async () => {
      const [state, profile, options, printerModels] = await Promise.all([
        makerSetup.getOnboarding(),
        makerSetup.getOwnerProfile(),
        orderOptions.getOrderOptions(),
        makerSetup.getPrinterModels(),
      ]);
      return { state, profile, options, printerModels };
    }),

    /** One printer's photos, for its edit form; null if there's no such printer. */
    printerPhotos: protectedProcedure
      .input(z.object({ id: z.string().min(1) }))
      .query(({ input }) => makerSetup.getPrinterPhotos(input.id)),

    saveProfile: protectedProcedure
      .input(makerProfile)
      .mutation(({ input }) => makerSetup.saveMakerProfile(input)),

    addPrinter: protectedProcedure
      .input(printer)
      .mutation(({ input }) => makerSetup.addPrinter(input)),

    /** Send SAVED_PHOTO in place of a saved photo to keep it. */
    updatePrinter: protectedProcedure
      .input(z.object({ id: z.string().min(1), printer }))
      .mutation(({ input }) =>
        makerSetup.updatePrinter(input.id, input.printer),
      ),

    removePrinter: protectedProcedure
      .input(z.object({ id: z.string().min(1) }))
      .mutation(({ input }) => makerSetup.removePrinter(input.id)),

    /** Every material at once; materials left out are switched off. */
    saveFilament: protectedProcedure
      .input(
        z.array(
          z.object({
            material,
            colourIds: z.array(z.string()),
            spools: z.number().optional(),
          }),
        ),
      )
      .mutation(async ({ input }) => {
        const result = await makerSetup.saveFilament(input);
        // The colours customers can pick come from live Makers' stock
        revalidateTag("order:options", { expire: 0 });
        return result;
      }),

    savePickup: protectedProcedure
      .input(z.object({ postalCode: z.string(), area: z.string().optional() }))
      .mutation(({ input }) => makerSetup.updatePickupLocation(input)),

    savePrices: protectedProcedure
      .input(prices)
      .mutation(({ input }) => makerSetup.savePrices(input)),

    setAcceptingJobs: protectedProcedure
      .input(z.object({ on: z.boolean() }))
      .mutation(async ({ input }) => {
        const result = await makerSetup.setAcceptingJobs(input.on);
        // The colours customers can pick come from live Makers' stock
        revalidateTag("order:options", { expire: 0 });
        return result;
      }),

    /**
     * A one-time link to Stripe's hosted payouts pages, opened in the app's
     * browser. `returnUrl` is the app address to come back to (our schemes only).
     */
    payoutsLink: protectedProcedure
      .input(
        z.object({
          kind: z.enum(["setup", "dashboard"]),
          returnUrl: z.string().min(1),
        }),
      )
      .mutation(({ input }) =>
        payoutsLink.payoutsLink(input.kind, { app: input.returnUrl }),
      ),

    /** Re-reads payout status from Stripe, after the app's browser closes. */
    refreshPayouts: protectedProcedure.mutation(() =>
      payoutsLink.refreshPayouts(),
    ),
  }),

  settings: settingsRouter,

  notifications: router({
    /** Newest first, from the customer's orders and their makers' photos. */
    list: protectedProcedure.query(() => notifications.listMyNotifications()),

    markRead: protectedProcedure.mutation(() =>
      notifications.markNotificationsRead(),
    ),

    /** This phone's Expo push token: push notifications go to it from now on. */
    registerPushToken: protectedProcedure
      .input(pushToken.extend({ hasQuietChannel: z.boolean().optional() }))
      .mutation(({ input }) =>
        pushTokens.registerPushToken(input.token, input.hasQuietChannel),
      ),

    /** Called before logging out, so the next person on this phone gets none. */
    unregisterPushToken: protectedProcedure
      .input(pushToken)
      .mutation(({ input }) => pushTokens.unregisterPushToken(input.token)),
  }),

  orders: router({
    list: protectedProcedure.query(() => customerOrders.listMyOrders()),

    byId: protectedProcedure
      .input(orderId)
      .query(({ input }) => customerOrders.getMyOrder(input.id)),

    /** The chat with the order's maker. Opening it marks their messages read. */
    chat: protectedProcedure.input(orderId).query(async ({ input }) => {
      const chat = await chats.getMyOrderChat(input.id);
      // A request, not a render: the app relies on this to mark them read
      if (chat) await chats.markOrderChatRead(input.id);
      return chat;
    }),

    /**
     * A sealed live query that changes when a message arrives in the order's
     * chat, for its customer or Maker. Null without Realtime. POST, since the
     * sealed query is a short-lived bearer token: the app renews it each minute.
     */
    chatSignal: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => chats.sealChatSignal(input.id)),

    /** Text, a photo (an image data URL), or both. */
    sendMessage: protectedProcedure
      .input(
        orderId
          .extend({
            text: z.string().trim().max(2000).optional(),
            photo: photo.optional(),
          })
          .refine((m) => !!m.text || !!m.photo, {
            message: "Write a message or add a photo.",
          }),
      )
      .mutation(({ input }) =>
        chats.sendOrderMessage(input.id, input.text, input.photo),
      ),

    /** Rate the maker of a collected order, once. */
    rate: protectedProcedure
      .input(
        orderId.extend({
          stars: z.number().int().min(1).max(5),
          tags: z.array(z.enum(RATING_TAGS)).max(RATING_TAGS.length),
          comment: z.string().trim().max(500).optional(),
        }),
      )
      .mutation(({ input: { id, ...rating } }) =>
        customerOrders.rateOrder(id, rating),
      ),

    /** Sends the cart as one request to the chosen owners. */
    send: protectedProcedure
      .input(z.object({ lines: requestLines, ownerIds, postalCode }))
      .mutation(({ input }) => send.sendRequest(input)),

    /** Sends an expired or released order to new owners. */
    chooseAgain: protectedProcedure
      .input(orderId.extend({ ownerIds, postalCode }))
      .mutation(({ input }) =>
        send.chooseMakersAgain(input.id, input.ownerIds, input.postalCode),
      ),

    cancel: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => customerOrders.cancelOrder(input.id)),

    confirmCollected: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => customerOrders.confirmCollected(input.id)),

    /**
     * Opens Stripe payment for the maker's total plus the service fee; the app
     * shows PaymentSheet with the client secret it returns.
     */
    startPayment: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => payment.startPayment(input.id)),

    /** Re-reads the payment from Stripe straight after PaymentSheet closes. */
    confirmPayment: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => payment.confirmPayment(input.id)),

    /** Turns down the maker's price; the order goes back to choosing makers. */
    declinePrice: protectedProcedure
      .input(orderId)
      .mutation(({ input }) => payment.declinePrice(input.id)),

    /** Reports a problem with a paid order. */
    report: protectedProcedure
      .input(
        orderId.extend({
          reason: z.enum(REPORT_REASONS),
          details: z.string().trim().max(1000).optional(),
        }),
      )
      .mutation(({ input }) =>
        customerOrders.reportProblem(input.id, input.reason, input.details),
      ),
  }),
});

export type AppRouter = typeof appRouter;
