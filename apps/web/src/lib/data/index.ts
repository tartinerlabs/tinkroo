/**
 * The only module pages read data through.
 *
 * Everything is in Postgres for the signed-in account: Maker setup (with
 * printer photos in the private printer-photos bucket), and orders, requests,
 * jobs and chats. The mock store now only holds fixed lists (materials,
 * colours, printer models, areas) and the row shapes the views use.
 *
 * Reads of the signed-in account's data are per-request (they read the
 * session from the request headers): pages wrap them in <Suspense>. Fixed
 * lists are static, and getOrderOptions is cached for everyone.
 */

import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  createRealtime,
  type RawSqlParameter,
  type RawSqlQuery,
  type RealtimeServer,
  rawSql,
  type SealedLiveQuery,
} from "@neon/realtime/server";
import { serializePayoutsBack } from "@web/app/api/payouts/back/search-params";
import { serializePayoutsStart } from "@web/app/api/payouts/start/search-params";
import { db as postgres } from "@web/db";
import { users } from "@web/db/schema/auth";
import {
  customerCartLines,
  customerProfiles,
  customerSavedModels,
} from "@web/db/schema/customers";
import {
  makerPrinters,
  makerProfiles,
  makerStock,
} from "@web/db/schema/makers";
import { pushTokens } from "@web/db/schema/notifications";
import {
  orderCandidates,
  orderChatMessages,
  orderChats,
  orderEvents,
  orderLineFiles,
  orderLines,
  orderPayments,
  orderReleases,
  orders as orderTable,
} from "@web/db/schema/orders";
import { blockedUsers, userSettings } from "@web/db/schema/settings";
import { sendEmails } from "@web/lib/email";
import { formatDateTime, formatSgd } from "@web/lib/format";
import { distanceKm, locatePostalCode, type Point } from "@web/lib/geocode";
import {
  cancelOpenPayments,
  issueRefunds,
  latestPaymentIntentId,
  PaymentError,
  preparePayment,
  type SavedCardsSession,
  syncPayment,
} from "@web/lib/payments";
import {
  createPayoutsLink,
  type Payouts,
  PayoutsError,
  payoutsFromRow,
  syncPayouts,
} from "@web/lib/payouts";
import { notify, type Push } from "@web/lib/push";
import { expireRequest } from "@web/workflows/expire-request";
import { measureCartLine } from "@web/workflows/measure-cart-line";
import { paymentDeadline } from "@web/workflows/payment-deadline";
import {
  and,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { cacheLife, cacheTag, io } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { start } from "workflow/api";
import {
  AREAS,
  type ChatRow,
  COLOURS,
  type LineRow,
  MATERIALS,
  makerEstimate,
  type OrderRow,
  type OwnerRow,
  POSTAL_SECTOR_AREA,
  PRINTER_MODELS,
  type PrinterRow,
  SERVICE_FEE_CENTS,
  type UserRow,
} from "./mock-store";
import { fail, ok } from "./result";
import { sessionUser, signedInSessionId, signedInUser } from "./session";
import { hasAskedOthers, matchMaker } from "./settings/matching";
import { blockBetween, lockPair } from "./settings/privacy";
import { requestSettingsRow } from "./settings/requests";
import type {
  ActionResult,
  ChatState,
  CustomerCartLine,
  CustomerItems,
  CustomerModel,
  Job,
  JobChat,
  JobGroup,
  JobStatus,
  JobStep,
  LineCheck,
  LineMeasure,
  LocalCustomerItems,
  Maker,
  MakerPrices,
  MakerProfileInput,
  MaterialId,
  ModelUpload,
  NearbyMakers,
  NewRequestLine,
  Order,
  OrderChat,
  OrderChatSummary,
  OrderLine,
  OrderNotification,
  OrderOptions,
  OrderStatus,
  OrderTotals,
  OwnerNavCounts,
  OwnerOnboarding,
  OwnerProfile,
  OwnerSummary,
  PriceEstimate,
  PrinterInput,
  PrinterModel,
  PrinterPhotos,
  Quote,
  RatingInput,
  ReadyOnOption,
  ReleaseCause,
  ReportReason,
  Request,
  UploadedFile,
} from "./types";
import {
  COLOUR_SYSTEMS,
  NOZZLE_SIZES_MM,
  PRINTER_BRANDS,
  PRINTER_TECHNOLOGIES,
  RATING_TAGS,
  REPORT_REASONS,
  SAVED_PHOTO,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Chats are deleted this long after handover + collection, or after release/cancel. */
const CHAT_KEEP_MS = 7 * DAY_MS;

/** The customer pays within a day of acceptance to keep the maker's date. */
const PAY_WITHIN_MS = DAY_MS;
/** How long before that the customer is reminded. */
const PAY_REMINDER_MS = 3 * 60 * 60 * 1000;
/** Saved as the release's reason when the time to pay ran out. */
const UNPAID = "Not paid in 24 hours";

// ---------- loading orders from Postgres ----------

/**
 * What one request needs about the signed-in person's orders, in the row
 * shapes the views below use. Loaded per call, never shared between requests.
 */
type Snapshot = {
  /** The signed-in account. */
  me: string;
  users: UserRow[];
  owners: OwnerRow[];
  orders: OrderRow[];
  chats: ChatRow[];
  /** How many orders each customer here has placed, for the Maker's view. */
  orderCounts: Record<string, number>;
};

const iso = (d: Date | null | undefined) => d?.toISOString();

const emptySnapshot = (me: string): Snapshot => ({
  me,
  users: [],
  owners: [],
  orders: [],
  chats: [],
  orderCounts: {},
});

/** The account and nothing loaded yet. */
const baseSnapshot = async () => emptySnapshot((await signedInUser()).id);

/** Orders this account placed, was asked to print, accepted or released. */
function loadOrders(me: string, id?: string) {
  return postgres.query.orders.findMany({
    where: {
      ...(id === undefined ? {} : { id }),
      OR: [
        { customerUserId: me },
        { makerUserId: me },
        { candidates: { makerUserId: me } },
        { releases: { makerUserId: me } },
      ],
    },
    with: {
      lines: { orderBy: { position: "asc" }, with: { files: true } },
      candidates: true,
      releases: { orderBy: { at: "asc" } },
      events: { orderBy: { at: "asc" } },
      chats: {
        with: { messages: { orderBy: { createdAt: "asc", id: "asc" } } },
      },
      payments: { where: { status: "succeeded" } },
    },
  });
}

type LoadedOrder = Awaited<ReturnType<typeof loadOrders>>[number];

function releaseCause({
  byCustomer,
  reason,
}: LoadedOrder["releases"][number]): ReleaseCause {
  if (!byCustomer) return "makerReleased";
  return reason === UNPAID ? "notPaid" : "priceDeclined";
}

function orderRow(o: LoadedOrder): OrderRow {
  const releasedBy = o.releases.map((r) => r.makerUserId);
  // Paid to the current Maker and not being refunded
  const payment = o.payments.find(
    (p) => p.makerUserId === o.makerUserId && !p.refundStatus,
  );
  return {
    id: o.id,
    customerId: o.customerUserId,
    ownerId: o.makerUserId ?? undefined,
    title: o.title,
    lines: o.lines.map((l) => ({
      id: l.id,
      name: l.name,
      material: l.material,
      colourId: l.colourId,
      quantity: l.quantity,
      sizeMm: (l.sizeMm as [number, number, number] | null) ?? undefined,
      gramsEach: l.gramsEach ?? undefined,
      minutesEach: l.minutesEach ?? undefined,
      sourceUrl: l.sourceUrl ?? undefined,
      files: l.files.map((f) => ({
        id: f.id,
        name: f.name,
        sizeBytes: f.sizeBytes,
        storageKey: f.storageKey ?? undefined,
      })),
      note: l.note ?? undefined,
    })),
    pickupArea: o.pickupArea,
    travel: o.travel,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
    events: o.events.map((e) => ({ status: e.status, at: e.at.toISOString() })),
    round: o.round,
    candidates: o.candidates
      .filter((c) => c.round === o.round)
      .map((c) => ({
        ownerId: c.makerUserId,
        state: c.state,
        distanceKm: c.distanceKm,
        note: c.note ?? undefined,
        dismissed: !!c.dismissedAt,
        estimate: c.estimate ?? undefined,
      })),
    askedBefore: [
      ...new Set([
        ...o.candidates
          .filter((c) => c.round < o.round)
          .map((c) => c.makerUserId),
        ...releasedBy,
      ]),
    ],
    distances: Object.fromEntries(
      o.candidates.map((c) => [c.makerUserId, c.distanceKm]),
    ),
    sentAt: iso(o.sentAt),
    expiresAt: iso(o.expiresAt),
    acceptedAt: iso(o.acceptedAt),
    readyOn: o.readyOn ?? undefined,
    quote:
      o.quoteTotalCents === null
        ? undefined
        : { totalCents: o.quoteTotalCents, note: o.quoteNote ?? undefined },
    payment: payment && {
      method: payment.method ?? "card",
      at: (payment.paidAt ?? payment.createdAt).toISOString(),
      totalCents: payment.amountCents,
      receiptNumber: payment.receiptNumber ?? "",
    },
    report:
      o.reportReason && o.reportedAt
        ? {
            reason: o.reportReason,
            details: o.reportDetails ?? undefined,
            at: o.reportedAt.toISOString(),
          }
        : undefined,
    printingAt: iso(o.printingAt),
    readyAt: iso(o.readyAt),
    pickupWindow: o.pickupWindow ?? undefined,
    collectionCode: o.collectionCode ?? undefined,
    handedOverAt: iso(o.handedOverAt),
    collectedAt: iso(o.collectedAt),
    printedLineIds: o.lines.filter((l) => l.printedAt).map((l) => l.id),
    releases: o.releases.map((r) => ({
      ownerId: r.makerUserId,
      reason: r.reason,
      at: r.at.toISOString(),
      acceptedAt: iso(r.acceptedAt),
      printingAt: iso(r.printingAt),
      cause: releaseCause(r),
    })),
    cancelledAt: iso(o.cancelledAt),
    rating:
      o.ratingStars !== null && o.ratedAt
        ? {
            stars: o.ratingStars,
            tags: o.ratingTags ?? [],
            comment: o.ratingComment ?? undefined,
            at: o.ratedAt.toISOString(),
          }
        : undefined,
  };
}

function chatRows(o: LoadedOrder): ChatRow[] {
  return o.chats.map((c) => ({
    orderId: c.orderId,
    ownerId: c.makerUserId,
    messages: c.messages.map((m) => ({
      id: m.id,
      authorId: m.authorUserId ?? "system",
      text: m.text ?? undefined,
      photo: m.photoKey ?? undefined,
      at: m.createdAt.toISOString(),
    })),
    ownerLastReadAt: iso(c.makerLastReadAt),
    customerLastReadAt: iso(c.customerLastReadAt),
    closedAt: iso(c.closedAt),
    disputeOpen: c.disputeOpen,
    deletedOn: iso(c.deletedAt),
  }));
}

/** People by id, with the area of their saved postal code. */
async function loadPeople(ids: string[]): Promise<UserRow[]> {
  if (ids.length === 0) return [];
  const rows = await postgres
    .select({
      id: users.id,
      name: users.name,
      postalCode: customerProfiles.postalCode,
    })
    .from(users)
    .leftJoin(customerProfiles, eq(customerProfiles.userId, users.id))
    .where(inArray(users.id, ids));
  return rows.map((u) => {
    const words = u.name.trim().split(/\s+/).filter(Boolean);
    const last = words.length > 1 ? words[words.length - 1] : undefined;
    const postalCode = u.postalCode ?? "";
    return {
      id: u.id,
      firstName: last ? words.slice(0, -1).join(" ") : (words[0] ?? ""),
      lastInitial: last?.[0].toUpperCase() ?? "",
      initials: ((words[0]?.[0] ?? "") + (last?.[0] ?? "")).toUpperCase(),
      // Customers don't save a postal code yet; it comes with real distance
      area: areaFor(postalCode) ?? "Singapore",
      postalCode,
    };
  });
}

const MAKER_WITH = {
  printers: { orderBy: { createdAt: "asc" } },
  stock: true,
} as const;

/** Saved Makers in the shape the views use, with their collected orders counted. */
async function toOwners(records: MakerRecord[]): Promise<OwnerRow[]> {
  const ids = records.map((m) => m.userId);
  const done = ids.length
    ? await postgres
        .select({ id: orderTable.makerUserId, n: count() })
        .from(orderTable)
        .where(
          and(
            inArray(orderTable.makerUserId, ids),
            eq(orderTable.status, "collected"),
          ),
        )
        .groupBy(orderTable.makerUserId)
    : [];
  return records.map((m) =>
    makerRow(m.userId, m, done.find((d) => d.id === m.userId)?.n ?? 0),
  );
}

/** Adds Makers (and their accounts) the snapshot doesn't have yet. */
async function withMakers(s: Snapshot, records: MakerRecord[]) {
  const fresh = records.filter(
    (m) => !s.owners.some((o) => o.userId === m.userId),
  );
  const [owners, people] = await Promise.all([
    toOwners(fresh),
    loadPeople(
      fresh
        .map((m) => m.userId)
        .filter((id) => !s.users.some((u) => u.id === id)),
    ),
  ]);
  s.owners.push(...owners);
  s.users.push(...people);
}

/**
 * The signed-in person's orders (or just order `id`), everyone on them, and
 * their chats. Expired requests are swept first.
 */
async function loadSnapshot(id?: string): Promise<Snapshot> {
  const s = await baseSnapshot();
  // The sweep reads the clock
  await io();
  await expireRequests();
  const loaded = await loadOrders(s.me, id);
  s.orders = loaded.map(orderRow);
  s.chats = loaded.flatMap(chatRows);
  releaseOverdue(s.orders);
  const makerIds = new Set([s.me]);
  const peopleIds = new Set([s.me]);
  for (const o of s.orders) {
    peopleIds.add(o.customerId);
    for (const makerId of [
      o.ownerId,
      ...o.candidates.map((c) => c.ownerId),
      ...o.askedBefore,
      ...o.releases.map((r) => r.ownerId),
    ])
      if (makerId) {
        makerIds.add(makerId);
        peopleIds.add(makerId);
      }
  }
  const customerIds = [...new Set(s.orders.map((o) => o.customerId))];
  const [people, records, counts] = await Promise.all([
    loadPeople([...peopleIds]),
    postgres.query.makerProfiles.findMany({
      where: { userId: { in: [...makerIds] } },
      with: MAKER_WITH,
    }),
    customerIds.length
      ? postgres
          .select({ id: orderTable.customerUserId, n: count() })
          .from(orderTable)
          .where(inArray(orderTable.customerUserId, customerIds))
          .groupBy(orderTable.customerUserId)
      : [],
  ]);
  s.users = people;
  s.owners = await toOwners(records);
  s.orderCounts = Object.fromEntries(counts.map((c) => [c.id, c.n]));
  return s;
}

/**
 * loadSnapshot once per request, for reads. Writes call loadSnapshot itself:
 * they read again after writing, and this would hand back what they read
 * before.
 */
const readSnapshot = cache(loadSnapshot);

/**
 * Requests nobody accepted in 24 h go to other Makers if the customer chose
 * that, and otherwise become Expired. Runs when each one's time is up
 * (workflows/expire-request.ts) and on every read, and is safe by several at
 * once. Whoever is looking may not be the customer: everything here is done
 * for the order's own customer.
 */
export async function expireRequests() {
  const due = await postgres
    .select({
      id: orderTable.id,
      customerId: orderTable.customerUserId,
      askOthers: userSettings.askOtherMakers,
      postalCode: customerProfiles.postalCode,
    })
    .from(orderTable)
    .leftJoin(userSettings, eq(userSettings.userId, orderTable.customerUserId))
    .leftJoin(
      customerProfiles,
      eq(customerProfiles.userId, orderTable.customerUserId),
    )
    .where(
      and(
        eq(orderTable.status, "requested"),
        lte(orderTable.expiresAt, new Date()),
      ),
    );
  if (due.length === 0) return;
  await Promise.all(
    due.map(async ({ id, customerId, askOthers, postalCode }) => {
      if (!askOthers || !postalCode) return;
      try {
        await askOtherMakers(id, customerId, postalCode);
      } catch (error) {
        // It expires as usual below
        console.error("[orders] couldn't ask other Makers", { id }, error);
      }
    }),
  );
  const expired = await postgres.transaction(async (tx) => {
    const expired = await tx
      .update(orderTable)
      .set({ status: "expired", updatedAt: sql`${orderTable.expiresAt}` })
      .where(
        and(
          inArray(
            orderTable.id,
            due.map((o) => o.id),
          ),
          // One just sent to other Makers has a new expiry
          eq(orderTable.status, "requested"),
          lte(orderTable.expiresAt, new Date()),
        ),
      )
      .returning({
        id: orderTable.id,
        at: orderTable.expiresAt,
        round: orderTable.round,
        customerId: orderTable.customerUserId,
        title: orderTable.title,
      });
    if (expired.length === 0) return [];
    await tx.insert(orderEvents).values(
      expired.map((e) => ({
        orderId: e.id,
        status: "expired" as const,
        at: e.at ?? new Date(),
      })),
    );
    for (const e of expired)
      await tx
        .update(orderCandidates)
        .set({ state: "expired" })
        .where(
          and(
            eq(orderCandidates.orderId, e.id),
            eq(orderCandidates.round, e.round),
            inArray(orderCandidates.state, ["waiting", "declined"]),
          ),
        );
    return expired;
  });
  for (const e of expired)
    notify([e.customerId], {
      kind: "requestEnded",
      title: `No Maker accepted your request · ${e.title}`,
      body: "The request stopped after 24 hours. You can select other Makers.",
      url: `/orders/${e.id}`,
    });
}

/**
 * Sends a request nobody accepted to the next nearest Makers who can print
 * it, once per order. False when it didn't go out.
 */
async function askOtherMakers(
  id: string,
  customerId: string,
  postalCode: string,
) {
  const area = areaFor(postalCode);
  const [order] = await loadOrders(customerId, id);
  if (!area || !order) return false;
  const row = orderRow(order);
  if (hasAskedOthers(row.round, row.events)) return false;
  const s = emptySnapshot(customerId);
  const lines = await measuredOrderLines(customerId, row.lines);
  const nearby = await nearbyMakers(
    s,
    customerId,
    lines,
    alreadyAsked(row),
    postalCode,
  );
  const makerIds = nearby.eligible.slice(0, MAX_MAKERS_FIRST).map((m) => m.id);
  if (makerIds.length === 0) return false;
  const sent = await sendRound(
    s,
    row,
    ["requested"],
    { lines, makerIds, area, nearby },
    lte(orderTable.expiresAt, new Date()),
  );
  // Another read got there first
  if (!sent) return false;
  notify([customerId], {
    kind: "requestEnded",
    title: `We sent your request to other Makers · ${row.title}`,
    body: `No Maker accepted it in 24 hours. We sent it to ${plural(makerIds.length, "more Maker")}.`,
    url: `/orders/${id}`,
  });
  notify(makerIds, newRequestPush(id, row.lines.length, area));
  return true;
}

// ---------- shaping rows for each viewer ----------

function userRow(s: Snapshot, userId: string): UserRow {
  const u = s.users.find((x) => x.id === userId);
  if (!u) throw new Error(`Unknown user ${userId}`);
  return u;
}

/** First name + initial, e.g. "Ru Chern C." */
const displayName = (u: UserRow) =>
  u.lastInitial ? `${u.firstName} ${u.lastInitial}.` : u.firstName;

function ownerRow(s: Snapshot, userId: string): OwnerRow {
  const o = s.owners.find((x) => x.userId === userId);
  if (!o) throw new Error(`Unknown owner ${userId}`);
  return o;
}

/** "Bambu Lab P1S" */
const printerName = (p: Pick<PrinterRow, "brand" | "model">) =>
  p.brand === "Other" ? p.model : `${p.brand} ${p.model}`;

function ownerSummary(s: Snapshot, userId: string): OwnerSummary {
  const u = userRow(s, userId);
  const o = ownerRow(s, userId);
  return {
    id: u.id,
    name: displayName(u),
    initials: u.initials,
    area: o.area ?? u.area,
    printer: o.printers[0] ? printerName(o.printers[0]) : "",
    printsDone: o.printsDone,
  };
}

/** An owner as customers see them: never the UEN, phone or other private fields. */
function maker(s: Snapshot, userId: string, distanceKm: number): Maker {
  const o = ownerRow(s, userId);
  const summary = ownerSummary(s, userId);
  return {
    ...summary,
    distanceKm,
    areaCenter: o.areaCenter ?? { latitude: 0, longitude: 0 },
    displayName: o.profile?.displayName ?? summary.name,
    yearsExperience: o.profile?.yearsExperience,
    hours: o.profile?.hours,
    printers: o.printers.map((p) => ({
      brand: p.brand,
      model: p.model,
      buildVolumeMm: [...p.buildVolumeMm],
    })),
    stock: o.stock
      .filter((st) => st.colourIds.length > 0)
      .map((st) => ({
        material: st.material,
        colours: st.colourIds.map((id) => COLOURS[id]),
      })),
    makerSince: o.makerSince,
  };
}

function toLine(row: LineRow): OrderLine {
  return {
    id: row.id,
    name: row.name,
    material: row.material,
    colour: COLOURS[row.colourId],
    quantity: row.quantity,
    sizeMm: row.sizeMm,
    gramsEach: row.gramsEach,
    minutesEach: row.minutesEach,
    grams:
      row.gramsEach === undefined ? undefined : row.gramsEach * row.quantity,
    minutes:
      row.minutesEach === undefined
        ? undefined
        : row.minutesEach * row.quantity,
    sourceUrl: row.sourceUrl,
    fileCount: row.files.length,
    note: row.note,
  };
}

/**
 * Sum of each line's value × quantity. Undefined if any line lacks it (models
 * sent as a link), so a partial sum never reads as the whole job.
 */
function knownSum(lines: LineRow[], each: (l: LineRow) => number | undefined) {
  return lines.every((l) => each(l) !== undefined)
    ? lines.reduce((n, l) => n + (each(l) ?? 0) * l.quantity, 0)
    : undefined;
}

function totals(lines: LineRow[]): OrderTotals {
  const sides = lines.flatMap((l) => l.sizeMm ?? []);
  return {
    models: lines.length,
    pieces: lines.reduce((n, l) => n + l.quantity, 0),
    grams: knownSum(lines, (l) => l.gramsEach),
    minutes: knownSum(lines, (l) => l.minutesEach),
    fileCount: lines.reduce((n, l) => n + l.files.length, 0),
    largestMm: sides.length ? Math.max(...sides) : undefined,
  };
}

/**
 * Fits any one of the owner's printers in any orientation, and the material +
 * colour is in stock. A model sent as a link has no size: it counts as fitting
 * (with at least one printer) and the maker checks the link.
 */
function lineCheck(line: LineRow, owner: OwnerRow): LineCheck {
  const size = [...(line.sizeMm ?? [])].sort((a, b) => a - b);
  const stock = owner.stock.find((s) => s.material === line.material);
  return {
    fits: owner.printers.some((p) => {
      const volume = [...p.buildVolumeMm].sort((a, b) => a - b);
      return size.every((mm, i) => mm <= volume[i]);
    }),
    inStock: !!stock?.colourIds.includes(line.colourId),
  };
}

/** The reason this owner can't print the whole order, if any. */
function cantPrint(row: OrderRow, owner: OwnerRow) {
  for (const line of row.lines) {
    const check = lineCheck(line, owner);
    const material = MATERIALS.find((m) => m.id === line.material)?.name;
    if (!check.fits) return `${line.name} doesn't fit your printer`;
    if (!check.inStock)
      return `You don't have ${material} ${COLOURS[line.colourId].name} in stock`;
  }
  return undefined;
}

// ---------- customer view ----------

/** The chat with the order's owner, or with the last owner who released it. */
function customerChatRow(s: Snapshot, row: OrderRow) {
  const ownerId = row.ownerId ?? row.releases.at(-1)?.ownerId;
  return ownerId
    ? s.chats.find((c) => c.orderId === row.id && c.ownerId === ownerId)
    : undefined;
}

function customerChatInfo(
  row: OrderRow,
  chat: ChatRow | undefined,
): { state: ChatState; deletesOn?: string } {
  if (!chat || chat.deletedOn)
    return { state: "deleted", deletesOn: chat?.deletedOn };
  let state: ChatState = "open";
  let from: string | undefined;
  // A released maker's chat stays closed, even after the order moves on.
  if (
    chat.closedAt ||
    chat.ownerId !== row.ownerId ||
    row.status === "released" ||
    row.status === "cancelled"
  ) {
    state = "read_only";
    from = chat.closedAt ?? row.updatedAt;
  } else if (row.handedOverAt && row.collectedAt) {
    state = "ending";
    from =
      Date.parse(row.handedOverAt) > Date.parse(row.collectedAt)
        ? row.handedOverAt
        : row.collectedAt;
  }
  if (!from || chat.disputeOpen) return { state };
  const deletesOn = new Date(Date.parse(from) + CHAT_KEEP_MS).toISOString();
  if (Date.parse(deletesOn) <= Date.now())
    return { state: "deleted", deletesOn };
  return { state, deletesOn };
}

/** A message from someone other than the signed-in person or Tinkroo. */
const isFromOther = (s: Snapshot, authorId: string) =>
  authorId !== "system" && authorId !== s.me;

function customerChatSummary(
  s: Snapshot,
  row: OrderRow,
): OrderChatSummary | undefined {
  const chat = customerChatRow(s, row);
  if (!chat) return undefined;
  const { state, deletesOn } = customerChatInfo(row, chat);
  // Only an open or ending chat can be opened from the app, and so read.
  const unread =
    state === "deleted" || state === "read_only"
      ? 0
      : chat.messages.filter(
          (m) =>
            isFromOther(s, m.authorId) &&
            (!chat.customerLastReadAt ||
              Date.parse(m.at) > Date.parse(chat.customerLastReadAt)),
        ).length;
  return { state, unread, deletesOn };
}

function toOrder(s: Snapshot, row: OrderRow): Order {
  const first = row.lines[0];
  const release = row.releases.at(-1);
  const withOwner =
    row.ownerId &&
    (row.status === "accepted" ||
      row.status === "printing" ||
      row.status === "ready");
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    lines: row.lines.map(toLine),
    file: {
      name: first.files[0]?.name ?? first.name,
      sizeBytes: first.files.reduce((n, f) => n + f.sizeBytes, 0),
      dimensionsMm: first.sizeMm,
    },
    material: first.material,
    colour: COLOURS[first.colourId],
    quantity: first.quantity,
    notes: first.note,
    gramsEach: first.gramsEach,
    minutesEach: first.minutesEach,
    pickupArea: row.pickupArea,
    travel: row.travel,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    events: row.events,
    owner: row.ownerId ? ownerSummary(s, row.ownerId) : undefined,
    expectedReadyOn: row.readyOn,
    quote: row.ownerId && row.quote ? { ...row.quote } : undefined,
    serviceFeeCents: SERVICE_FEE_CENTS,
    payment: row.payment && { ...row.payment },
    payBy:
      row.status === "accepted" && !row.payment && row.acceptedAt
        ? new Date(Date.parse(row.acceptedAt) + PAY_WITHIN_MS).toISOString()
        : undefined,
    report: row.report && { ...row.report },
    pickup: withOwner
      ? {
          postalCode: ownerRow(s, row.ownerId as string).postalCode ?? "",
          window: row.status === "ready" ? row.pickupWindow : undefined,
        }
      : undefined,
    collectionCode: withOwner ? row.collectionCode : undefined,
    handedOverAt: row.handedOverAt,
    release: release && {
      ownerName: displayName(userRow(s, release.ownerId)),
      reason: release.reason,
      at: release.at,
      cause: release.cause,
      byCustomer: release.cause !== "makerReleased" || undefined,
    },
    round: row.round,
    candidates: row.candidates
      .map((c) => ({
        maker: maker(s, c.ownerId, c.distanceKm),
        state: c.state,
        note: c.note,
      }))
      .sort((a, b) => a.maker.distanceKm - b.maker.distanceKm),
    // Once a round has ended, its owners count as asked before too.
    askedBefore: (row.status === "expired" || row.status === "released"
      ? alreadyAsked(row)
      : row.askedBefore
    ).map((id) => maker(s, id, row.distances?.[id] ?? 0)),
    sentAt: row.sentAt,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    printingAt: row.printingAt,
    readyAt: row.readyAt,
    collectedAt: row.collectedAt,
    cancelledAt: row.cancelledAt,
    chat: customerChatSummary(s, row),
    rating: row.rating && {
      orderId: row.id,
      stars: row.rating.stars,
      tags: [...row.rating.tags],
      comment: row.rating.comment,
      customerFirstName: userRow(s, row.customerId).firstName,
      at: row.rating.at,
    },
  };
}

const byUpdated = (a: { updatedAt: string }, b: { updatedAt: string }) =>
  b.updatedAt.localeCompare(a.updatedAt);

/**
 * Materials, and the colours live Makers have in stock. The same for everyone,
 * so cached; the Maker writes that change it update the "order:options" tag.
 */
export async function getOrderOptions(): Promise<OrderOptions> {
  "use cache";
  cacheLife("hours");
  cacheTag("order:options");
  const stock = await postgres
    .select({ colourIds: makerStock.colourIds })
    .from(makerStock)
    .innerJoin(makerProfiles, eq(makerProfiles.userId, makerStock.makerUserId))
    .where(
      and(
        eq(makerProfiles.acceptingJobs, true),
        isNull(makerProfiles.suspendedAt),
      ),
    );
  const colourIds = new Set(stock.flatMap((st) => st.colourIds));
  return {
    materials: MATERIALS,
    colours: Object.values(COLOURS).filter((c) => colourIds.has(c.id)),
    palette: Object.values(COLOURS),
    areas: AREAS,
  };
}

export async function listMyOrders(): Promise<Order[]> {
  const s = await readSnapshot();
  return s.orders
    .filter((o) => o.customerId === s.me)
    .sort(byUpdated)
    .map((o) => toOrder(s, o));
}

/** The order's chat. Reading it doesn't mark anything read: see markOrderChatRead. */
export async function getMyOrderChat(id: string): Promise<OrderChat | null> {
  const s = await readSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return null;
  const chat = customerChatRow(s, row);
  const { state, deletesOn } = customerChatInfo(row, chat);
  if (!chat || state === "deleted")
    return { orderId: id, state: "deleted", messages: [], deletesOn };
  const firstUnreadId = chat.messages.find(
    (m) =>
      isFromOther(s, m.authorId) &&
      (!chat.customerLastReadAt ||
        Date.parse(m.at) > Date.parse(chat.customerLastReadAt)),
  )?.id;
  return {
    orderId: id,
    state,
    deletesOn,
    firstUnreadId,
    messages: await Promise.all(
      chat.messages.map(async (m) => ({
        id: m.id,
        kind:
          m.authorId === "system"
            ? "system"
            : m.authorId === s.me
              ? "mine"
              : "theirs",
        text: m.text,
        photo: m.photo && (await chatPhotoLink(m.photo)),
        at: m.at,
      })),
    ),
  };
}

/** Marks the maker's messages in the order's chat as read by its customer. */
export async function markOrderChatRead(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const chat = customerChatRow(s, row);
  const { state } = customerChatInfo(row, chat);
  if (!chat || state === "deleted") return ok;
  await postgres
    .update(orderChats)
    .set({ customerLastReadAt: new Date() })
    .where(
      and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, chat.ownerId)),
    );
  return ok;
}

/** Sends a message, a photo (an image data URL) or both to the order's maker. */
export async function sendOrderMessage(
  id: string,
  text = "",
  photo?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const chat = customerChatRow(s, row);
  const { state } = customerChatInfo(row, chat);
  if (!chat || state === "read_only" || state === "deleted")
    return fail("read_only", "Messages are closed for this order.");
  if (!text.trim() && !photo)
    return fail("invalid_input", "Write a message or add a photo.");
  const badPhoto = photo && photoError(photo);
  if (badPhoto) return fail("invalid_input", badPhoto);
  const blocked = await blockBetween(s.me, chat.ownerId);
  if (blocked)
    return fail(
      "read_only",
      blocked === "mine"
        ? "You blocked this person. Unblock them to send a message."
        : "Messages are closed for this order.",
    );
  const photoKey = photo ? await storeChatPhoto(id, chat.ownerId, photo) : null;
  const at = new Date();
  await postgres.transaction(async (tx) => {
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: chat.ownerId,
      authorUserId: s.me,
      text: text.trim() || null,
      photoKey,
      createdAt: at,
    });
    await tx
      .update(orderChats)
      .set({ customerLastReadAt: at })
      .where(
        and(
          eq(orderChats.orderId, id),
          eq(orderChats.makerUserId, chat.ownerId),
        ),
      );
  });
  notify([chat.ownerId], {
    kind: "customerMessage",
    title: `${userRow(s, s.me).firstName} · ${row.title}`,
    body: text.trim() || "This message has a photo.",
    url: `/jobs/chat/${id}`,
  });
  return ok;
}

export async function getMyOrder(id: string): Promise<Order | null> {
  const s = await readSnapshot(id);
  const row = myOrderRow(s, id);
  return row ? toOrder(s, row) : null;
}

/** An order that came back, as the customer's notifications say it. */
const RELEASED_NEWS: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} released the order.`,
  priceDeclined: (maker) => `You declined ${maker}'s price.`,
  notPaid: () => "The time to pay ended.",
};

/** First name of the owner who accepted at `at`: one who released it later, else the current owner. */
function acceptedBy(s: Snapshot, row: OrderRow, at: string) {
  const ownerId =
    row.releases.find((r) => r.acceptedAt === at)?.ownerId ?? row.ownerId;
  return ownerId ? userRow(s, ownerId).firstName : "A Maker";
}

/**
 * The customer's notifications, newest first, derived from their orders'
 * events and the photos their makers sent. Read once they opened the list
 * after it happened (or, for a photo, opened the chat).
 */
export async function listMyNotifications(): Promise<OrderNotification[]> {
  const s = await readSnapshot();
  const profile = await postgres.query.customerProfiles.findFirst({
    where: { userId: s.me },
  });
  const readAt = iso(profile?.notificationsReadAt);
  const seen = (at: string, since?: string) =>
    !!since && Date.parse(at) <= Date.parse(since);
  const items: OrderNotification[] = [];
  for (const row of s.orders) {
    if (row.customerId !== s.me || row.status === "cancelled") continue;
    const add = (
      kind: OrderNotification["kind"],
      key: string,
      text: string,
      at: string,
      read = seen(at, readAt),
    ) =>
      items.push({
        id: `${row.id}-${kind}-${key}`,
        kind,
        orderId: row.id,
        code: row.id,
        text,
        at,
        read,
      });
    for (const e of row.events) {
      if (e.status === "accepted") {
        const name = acceptedBy(s, row, e.at);
        // A released owner's total is gone; only the current owner's shows.
        const isCurrent =
          !!row.ownerId && !row.releases.some((r) => r.acceptedAt === e.at);
        add(
          "accepted",
          e.at,
          isCurrent && row.quote
            ? `${name} accepted, total ${formatSgd(row.quote.totalCents)}`
            : `${name} accepted your request`,
          e.at,
        );
      } else if (e.status === "ready" && row.ownerId) {
        const owner = ownerSummary(s, row.ownerId);
        add(
          "ready",
          e.at,
          `Ready to collect from ${userRow(s, row.ownerId).firstName} in ${owner.area}`,
          e.at,
        );
      } else if (e.status === "expired") {
        add(
          "expired",
          e.at,
          "No one accepted in 24 h. Choose other Makers.",
          e.at,
        );
      } else if (e.status === "released") {
        const release = row.releases.find((r) => r.at === e.at);
        const name = release
          ? userRow(s, release.ownerId).firstName
          : "Your Maker";
        add(
          "released",
          e.at,
          `${RELEASED_NEWS[release?.cause ?? "makerReleased"](name)} Choose other Makers.`,
          e.at,
        );
      }
    }
    for (const chat of s.chats) {
      if (chat.orderId !== row.id || chat.deletedOn) continue;
      for (const m of chat.messages)
        if (m.photo && isFromOther(s, m.authorId))
          add(
            "photo",
            m.id,
            `${userRow(s, m.authorId).firstName} sent a photo`,
            m.at,
            seen(m.at, readAt) || seen(m.at, chat.customerLastReadAt),
          );
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** A Maker's profile as customers see it. Null for an unknown id or the customer themself. */
export async function getMaker(
  id: string,
  postalCode?: string,
): Promise<Maker | null> {
  const s = await baseSnapshot();
  if (id === s.me) return null;
  const record = await postgres.query.makerProfiles.findFirst({
    where: { userId: id },
    with: MAKER_WITH,
  });
  if (!record) return null;
  await withMakers(s, [record]);
  const from = postalCode ? await locatePostalCode(postalCode) : null;
  return maker(
    s,
    id,
    (from && (await makerDistance(record.postalCode, from))) ?? 0,
  );
}

/** How far a Maker's pickup postal code is from a point, or null if unknown. */
async function makerDistance(postalCode: string | null, from: Point) {
  const to = postalCode ? await locatePostalCode(postalCode) : null;
  return to ? distanceKm(from, to) : null;
}

// ---------- owner view ----------

const myCandidate = (s: Snapshot, row: OrderRow) =>
  row.candidates.find((c) => c.ownerId === s.me);

/** Rows that went to this owner as a request. Never the owner's own orders. */
function requestRows(s: Snapshot) {
  return s.orders.filter((o) => o.customerId !== s.me && myCandidate(s, o));
}

function requestState(s: Snapshot, row: OrderRow): Request["state"] {
  const c = myCandidate(s, row);
  if (!c) return "expired";
  if (c.state === "accepted") return "accepted";
  if (c.state === "expired" || row.status === "expired") return "expired";
  if (c.state === "cleared" || row.status !== "requested") return "cleared";
  if (c.state === "declined") return "declined";
  return "open";
}

function toRequest(s: Snapshot, row: OrderRow): Request {
  const owner = ownerRow(s, s.me);
  const state = requestState(s, row);
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    lines: row.lines.map((l) => ({ ...toLine(l), check: lineCheck(l, owner) })),
    state,
    clearedBy:
      state === "cleared"
        ? row.status === "cancelled"
          ? "customer_cancelled"
          : "other_owner"
        : undefined,
    customerArea: row.pickupArea,
    distanceKm: myCandidate(s, row)?.distanceKm ?? 0,
    otherOwners: row.candidates.length - 1,
    clearedOwners: row.candidates.filter((c) => c.state === "cleared").length,
    sentAt: row.sentAt ?? row.createdAt,
    expiresAt: row.expiresAt ?? row.createdAt,
    estimate: myCandidate(s, row)?.estimate,
  };
}

/** Rows this owner accepted, including ones they released or the customer cancelled. */
function jobRows(s: Snapshot) {
  return s.orders.filter(
    (o) => o.ownerId === s.me || o.releases.some((r) => r.ownerId === s.me),
  );
}

function jobStatus(s: Snapshot, row: OrderRow): JobStatus {
  if (row.releases.some((r) => r.ownerId === s.me)) return "released";
  return row.status as JobStatus;
}

function chatRow(s: Snapshot, orderId: string) {
  return s.chats.find((c) => c.orderId === orderId && c.ownerId === s.me);
}

function chatInfo(
  s: Snapshot,
  row: OrderRow,
  chat: ChatRow | undefined,
): { state: ChatState; deletesOn?: string } {
  if (!chat || chat.deletedOn)
    return { state: "deleted", deletesOn: chat?.deletedOn };
  const status = jobStatus(s, row);
  let state: ChatState = "open";
  let from: string | undefined;
  if (status === "released" || status === "cancelled") {
    state = "read_only";
    from = chat.closedAt ?? row.updatedAt;
  } else if (row.handedOverAt && row.collectedAt) {
    state = "ending";
    from = [row.handedOverAt, row.collectedAt].sort().at(-1);
  }
  if (!from || chat.disputeOpen) return { state };
  const deletesOn = new Date(Date.parse(from) + CHAT_KEEP_MS).toISOString();
  if (Date.parse(deletesOn) <= Date.now())
    return { state: "deleted", deletesOn };
  return { state, deletesOn };
}

function unreadCount(s: Snapshot, chat: ChatRow | undefined) {
  if (!chat || chat.deletedOn) return 0;
  return chat.messages.filter(
    (m) =>
      isFromOther(s, m.authorId) &&
      (!chat.ownerLastReadAt || m.at > chat.ownerLastReadAt),
  ).length;
}

/** This owner's release of the row, if they released it. */
const myRelease = (s: Snapshot, row: OrderRow) =>
  row.releases.findLast((r) => r.ownerId === s.me);

function jobSteps(s: Snapshot, row: OrderRow, status: JobStatus): JobStep[] {
  // A released job shows this owner's own times, not a later owner's
  const release = status === "released" ? myRelease(s, row) : undefined;
  const reached: Omit<JobStep, "state">[] = release
    ? [
        { key: "accepted", label: "Accepted", at: release.acceptedAt },
        { key: "printing", label: "Printing", at: release.printingAt },
        { key: "ready", label: "Ready" },
        { key: "handed_over", label: "Handed over" },
      ]
    : [
        { key: "accepted", label: "Accepted", at: row.acceptedAt },
        { key: "printing", label: "Printing", at: row.printingAt },
        { key: "ready", label: "Ready", at: row.readyAt },
        { key: "handed_over", label: "Handed over", at: row.handedOverAt },
      ];
  const ended = status === "released" || status === "cancelled";
  const last = reached.findLastIndex((st) => st.at);
  return reached.map((st, i) => ({
    ...st,
    state: !st.at
      ? "todo"
      : i === last && !ended && st.key !== "handed_over"
        ? "current"
        : "done",
  }));
}

/** The owner's view. Never includes the collection code. */
function toJob(s: Snapshot, row: OrderRow): Job {
  const customer = userRow(s, row.customerId);
  const status = jobStatus(s, row);
  const chat = chatRow(s, row.id);
  const release = status === "released" ? myRelease(s, row) : undefined;
  const chatState = chatInfo(s, row, chat);
  return {
    ...totals(row.lines),
    id: row.id,
    title: row.title,
    status,
    lines: row.lines.map(toLine),
    files: row.lines.flatMap((l) =>
      l.files.flatMap((f) =>
        f.id
          ? [
              {
                id: f.id,
                name: f.name,
                sizeBytes: f.sizeBytes,
                lineId: l.id,
                modelName: l.name,
              },
            ]
          : [],
      ),
    ),
    printedLineIds: [...row.printedLineIds],
    customer: {
      id: customer.id,
      name: displayName(customer),
      firstName: customer.firstName,
      initials: customer.initials,
      area: row.pickupArea,
      distanceKm: myCandidate(s, row)?.distanceKm ?? 0,
      ordersCount: s.orderCounts[customer.id] ?? 0,
    },
    acceptedAt:
      (release ? release.acceptedAt : row.acceptedAt) ?? row.createdAt,
    readyOn: row.readyOn ?? "",
    quote: !release && row.quote ? { ...row.quote } : undefined,
    paidAt: release ? undefined : row.payment?.at,
    payBy:
      status === "accepted" && !row.payment && row.acceptedAt
        ? new Date(Date.parse(row.acceptedAt) + PAY_WITHIN_MS).toISOString()
        : undefined,
    printingAt: release ? release.printingAt : row.printingAt,
    readyAt: release ? undefined : row.readyAt,
    pickupWindow: release ? undefined : row.pickupWindow,
    handedOverAt: row.handedOverAt,
    collectedAt: row.collectedAt,
    release: release && {
      reason: release.reason,
      at: release.at,
      cause: release.cause,
    },
    cancelledAt: row.cancelledAt,
    steps: jobSteps(s, row, status),
    unread: unreadCount(s, chat),
    chatState: chatState.state,
    chatDeletesOn: chatState.deletesOn,
  };
}

/** Open requests for this owner, plus "accepted by someone else" cards not yet dismissed. Newest first. */
export async function listRequests(): Promise<Request[]> {
  const s = await readSnapshot();
  return requestRows(s)
    .filter((o) => {
      const state = requestState(s, o);
      return (
        state === "open" ||
        (state === "cleared" && !myCandidate(s, o)?.dismissed)
      );
    })
    .sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))
    .map((o) => toRequest(s, o));
}

/** Any request sent to this owner, in any state. Null if it never went to them. */
export async function getRequest(id: string): Promise<Request | null> {
  const s = await readSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  return row ? toRequest(s, row) : null;
}

/**
 * Days the owner can pick when accepting. One is marked as suggested: their
 * usual time to print if they set one, otherwise from the print time.
 */
export async function getReadyOnOptions(id: string): Promise<ReadyOnOption[]> {
  const s = await readSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  const minutes = (row && totals(row.lines).minutes) ?? 0;
  const usual = (await requestSettingsRow(s.me))?.usualDays;
  const suggested = usual ?? Math.min(3, Math.max(1, Math.ceil(minutes / 600)));
  const isoDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const days: { days: number; label: ReadyOnOption["label"] }[] = [
    { days: 1, label: "Tomorrow" },
    { days: 2, label: "In 2 days" },
    { days: 3, label: "In 3 days" },
  ];
  if (usual === 7) days.push({ days: 7, label: "In 1 week" });
  return days.map(({ days, label }) => ({
    isoDate: isoDate.format(new Date(Date.now() + days * DAY_MS)),
    label,
    suggested: days === suggested,
    usual: days === usual,
  }));
}

const GROUPS: { key: JobGroup["key"]; title: string; has: JobStatus[] }[] = [
  { key: "ready", title: "Ready to collect", has: ["ready"] },
  { key: "printing", title: "Printing", has: ["printing"] },
  { key: "accepted", title: "Accepted", has: ["accepted"] },
  { key: "collected", title: "Collected", has: ["collected"] },
  {
    key: "closed",
    title: "Released or cancelled",
    has: ["released", "cancelled"],
  },
];

/** My jobs, grouped Ready, Printing, Accepted, Collected, Released or cancelled. Empty groups left out. */
export async function listMyJobs(): Promise<JobGroup[]> {
  const s = await readSnapshot();
  const jobs = jobRows(s)
    .sort(byUpdated)
    .map((o) => toJob(s, o));
  return GROUPS.map(({ key, title, has }) => ({
    key,
    title,
    jobs: jobs.filter((j) => has.includes(j.status)),
  })).filter((g) => g.jobs.length > 0);
}

/**
 * A short-lived link to download one of a job's model files. Only the Maker
 * who has the order, while it is accepted, printing or ready.
 */
export async function getJobFileLink(
  id: string,
  fileId: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await signedInUser();
  if (!isUuid(fileId)) return fail("not_found", "This file isn't here.");
  const order = await postgres.query.orders.findFirst({
    where: {
      id,
      makerUserId: user.id,
      status: { in: ["accepted", "printing", "ready"] },
    },
    with: { lines: { with: { files: { where: { id: fileId } } } } },
  });
  const file = order?.lines.flatMap((l) => l.files)[0];
  if (!file?.storageKey)
    return fail("not_found", "You can't download this file now.");
  const url = await getSignedUrl(
    photoStore,
    new GetObjectCommand({
      Bucket: MODEL_FILE_BUCKET,
      Key: file.storageKey,
      ResponseContentDisposition: `attachment; filename="${file.name.replace(/[^\x20-\x7e]|["\\]/g, "_")}"`,
    }),
    { expiresIn: MODEL_FILE_LINK_SECONDS },
  );
  return { ok: true, data: { url } };
}

/** A job this owner accepted (including released or cancelled ones). */
export async function getJob(id: string): Promise<Job | null> {
  const s = await readSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  return row ? toJob(s, row) : null;
}

/** The job's chat. Reading it doesn't mark anything read: see markJobChatRead. */
export async function getJobChat(id: string): Promise<JobChat | null> {
  const s = await readSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return null;
  const chat = chatRow(s, id);
  const { state, deletesOn } = chatInfo(s, row, chat);
  const customer = userRow(s, row.customerId);
  const deleted = state === "deleted" || !chat;
  const messages = deleted
    ? []
    : await Promise.all(
        chat.messages.map(async (m) => ({
          id: m.id,
          kind:
            m.authorId === "system"
              ? ("system" as const)
              : m.authorId === s.me
                ? ("mine" as const)
                : ("theirs" as const),
          text: m.text,
          photo: m.photo && (await chatPhotoLink(m.photo)),
          at: m.at,
        })),
      );
  const firstUnreadId = deleted
    ? undefined
    : chat.messages.find(
        (m) =>
          isFromOther(s, m.authorId) &&
          (!chat.ownerLastReadAt || m.at > chat.ownerLastReadAt),
      )?.id;
  return {
    jobId: id,
    state,
    messages,
    firstUnreadId,
    deletesOn,
    disputeOpen: chat?.disputeOpen ?? false,
    customer: {
      id: customer.id,
      name: displayName(customer),
      firstName: customer.firstName,
      initials: customer.initials,
    },
  };
}

/** Marks the customer's messages in the job's chat as read by this Maker. */
export async function markJobChatRead(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return fail("not_found", "Job not found.");
  const chat = chatRow(s, id);
  const { state } = chatInfo(s, row, chat);
  if (!chat || state === "deleted") return ok;
  await postgres
    .update(orderChats)
    .set({ makerLastReadAt: new Date() })
    .where(and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, s.me)));
  return ok;
}

let realtime: RealtimeServer<RawSqlQuery<unknown>> | undefined;

/**
 * Seals a live query whose one row changes whenever a message arrives in
 * order `id`'s chat, for its customer or Maker. The chat screens reload the
 * chat when it does, so photos, read marks and states stay as they are.
 * Null where Realtime isn't set up: the screens then refresh as before.
 */
export async function sealChatSignal(
  id: string,
): Promise<SealedLiveQuery<{ id: string }> | null> {
  const secret = process.env.NEON_REALTIME_SECRET;
  if (!secret) return null;
  const { id: me } = await signedInUser();
  realtime ??= createRealtime({
    secret,
    db: new URL(process.env.DATABASE_URL ?? "").pathname.slice(1),
  });
  // Drizzle writes the SQL; Realtime's Drizzle adapter doesn't support
  // drizzle-orm 1.0 yet. The join keeps it live: someone no longer on the
  // order stops seeing it.
  const query = postgres
    .select({ id: orderChatMessages.id })
    .from(orderChatMessages)
    .innerJoin(orderTable, eq(orderTable.id, orderChatMessages.orderId))
    .where(
      and(
        eq(orderChatMessages.orderId, id),
        or(
          eq(orderChatMessages.makerUserId, me),
          eq(orderTable.customerUserId, me),
        ),
      ),
    )
    .orderBy(desc(orderChatMessages.createdAt), desc(orderChatMessages.id))
    .limit(1)
    .toSQL();
  return realtime.seal({
    query: rawSql<{ id: string }>(query.sql, query.params as RawSqlParameter[]),
  });
}

// ---------- Maker setup: Postgres and the printer-photos bucket ----------

type MakerRecord = typeof makerProfiles.$inferSelect & {
  printers: (typeof makerPrinters.$inferSelect)[];
  stock: (typeof makerStock.$inferSelect)[];
};

const PHOTO_BUCKET = "printer-photos";
/** How long a link to a printer or chat photo works. */
const PHOTO_LINK_SECONDS = 15 * 60;

/** Reads the bucket's credentials, endpoint and region from the AWS_* variables Neon sets. */
const photoStore = new S3Client({ forcePathStyle: true });

const isUuid = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/**
 * The signed-in account's name, email and photo, for navigation. Null when
 * logged out: Overview, Saved and the cart open without an account.
 */
export const getCurrentUser = cache(async () => {
  const user = await sessionUser();
  if (!user) return null;
  const { id, name, email, image } = user;
  return { id, name, email, image };
});

/** The Maker's saved setup, or undefined before their first save. */
async function loadMaker(userId: string): Promise<MakerRecord | undefined> {
  return postgres.query.makerProfiles.findFirst({
    where: { userId },
    with: {
      printers: { orderBy: { createdAt: "asc" } },
      stock: true,
    },
  });
}

/** Makes the Maker row on the first save of any setup step. */
async function ensureMaker(userId: string) {
  await postgres.insert(makerProfiles).values({ userId }).onConflictDoNothing();
}

/** A saved printer, with its photo keys in place of photos. */
function printerFromRecord(p: MakerRecord["printers"][number]): PrinterRow {
  return {
    id: p.id,
    brand: p.brand,
    model: p.model,
    nickname: p.nickname ?? undefined,
    technology: p.technology,
    buildVolumeMm: [p.buildWidthMm, p.buildDepthMm, p.buildHeightMm],
    nozzlesMm: p.nozzlesMm ?? undefined,
    multiColour: p.multiColour,
    colourSystem: p.colourSystem ?? undefined,
    maxColours: p.maxColours ?? undefined,
    multiMaterial: p.multiMaterial ?? undefined,
    enclosed: p.enclosed ?? undefined,
    layerHeightMm:
      p.layerHeightMinMm !== null && p.layerHeightMaxMm !== null
        ? [p.layerHeightMinMm, p.layerHeightMaxMm]
        : undefined,
    photos: {
      printer: p.printerPhotoKey,
      serial: p.serialPhotoKey ?? undefined,
      print: p.printPhotoKey ?? undefined,
    },
  };
}

/** A checked printer as table columns. Its photos must already be keys. */
const printerColumns = (p: PrinterRow) => ({
  brand: p.brand,
  model: p.model,
  nickname: p.nickname ?? null,
  technology: p.technology,
  buildWidthMm: p.buildVolumeMm[0],
  buildDepthMm: p.buildVolumeMm[1],
  buildHeightMm: p.buildVolumeMm[2],
  nozzlesMm: p.nozzlesMm ?? null,
  multiColour: p.multiColour,
  colourSystem: p.colourSystem ?? null,
  maxColours: p.maxColours ?? null,
  multiMaterial: p.multiMaterial ?? null,
  enclosed: p.enclosed ?? null,
  layerHeightMinMm: p.layerHeightMm?.[0] ?? null,
  layerHeightMaxMm: p.layerHeightMm?.[1] ?? null,
  printerPhotoKey: p.photos.printer,
  serialPhotoKey: p.photos.serial ?? null,
  printPhotoKey: p.photos.print ?? null,
});

/** The saved setup in the shape the setup checks use. */
function makerRow(
  userId: string,
  m: MakerRecord | undefined,
  printsDone = 0,
): OwnerRow {
  return {
    userId,
    area: m?.area ?? undefined,
    postalCode: m?.postalCode ?? undefined,
    profile:
      m?.displayName && m.kind
        ? {
            displayName: m.displayName,
            kind: m.kind,
            uen: m.uen ?? undefined,
            yearsExperience: m.yearsExperience ?? undefined,
            hours: m.hours ?? undefined,
            phone: m.phone ?? undefined,
          }
        : undefined,
    printers: m?.printers.map(printerFromRecord) ?? [],
    makerSince: (m?.createdAt ?? new Date()).toISOString().slice(0, 10),
    printsDone,
    acceptingJobs: m?.acceptingJobs ?? false,
    stock:
      m?.stock.map((s) => ({
        material: s.material,
        spools: s.spools,
        colourIds: s.colourIds,
      })) ?? [],
    prices: m?.prices ?? undefined,
  };
}

/** Saves the new photos (data URLs) to the bucket and returns every photo as a key. */
async function storePhotos(
  userId: string,
  printerId: string,
  photos: PrinterPhotos,
): Promise<PrinterPhotos> {
  const store = async (slot: keyof PrinterPhotos) => {
    const photo = photos[slot];
    const match = photo && /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
    if (!match) return photo;
    const key = `makers/${userId}/printers/${printerId}/${slot}-${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
    await photoStore.send(
      new PutObjectCommand({
        Bucket: PHOTO_BUCKET,
        Key: key,
        Body: Buffer.from(match[3], "base64"),
        ContentType: match[1],
      }),
    );
    return key;
  };
  const [printer, serial, print] = await Promise.all([
    store("printer"),
    store("serial"),
    store("print"),
  ]);
  return { printer: printer ?? "", serial, print };
}

/** Deletes photos no longer used. A failed delete only leaves a stray file. */
async function deletePhotos(keys: (string | undefined)[]) {
  await Promise.allSettled(
    keys
      .filter((key): key is string => !!key)
      .map((key) =>
        photoStore.send(
          new DeleteObjectCommand({ Bucket: PHOTO_BUCKET, Key: key }),
        ),
      ),
  );
}

const CHAT_PHOTO_BUCKET = "chat-photos";

/** Saves a checked chat photo (a data URL) to the bucket and returns its key. */
async function storeChatPhoto(
  orderId: string,
  makerUserId: string,
  photo: string,
) {
  const match = /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
  if (!match) throw new Error("Not a photo");
  const key = `orders/${orderId}/${makerUserId}/${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
  await photoStore.send(
    new PutObjectCommand({
      Bucket: CHAT_PHOTO_BUCKET,
      Key: key,
      Body: Buffer.from(match[3], "base64"),
      ContentType: match[1],
    }),
  );
  return key;
}

/** A short-lived link to a chat photo, for the people in that chat. */
function chatPhotoLink(key: string) {
  return getSignedUrl(
    photoStore,
    new GetObjectCommand({ Bucket: CHAT_PHOTO_BUCKET, Key: key }),
    { expiresIn: PHOTO_LINK_SECONDS },
  );
}

// ---------- Model files: the private model-files bucket ----------

const MODEL_FILE_BUCKET = "model-files";
/** Largest model file a customer can upload. */
const MODEL_FILE_MAX_BYTES = 100 * 1024 * 1024;
const MODEL_FILE_TYPES = ["stl", "3mf", "obj"];
/** Every model file is uploaded and stored as plain bytes. */
const MODEL_FILE_CONTENT_TYPE = "application/octet-stream";
/** How long an upload or download link works. */
const MODEL_FILE_LINK_SECONDS = 10 * 60;

const modelFilePrefix = (userId: string) => `customers/${userId}/models/`;
const modelFileType = (name: string) =>
  /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();

/** Why this file can't be uploaded, if it can't. */
function modelFileError(name: string, sizeBytes: number) {
  const type = modelFileType(name);
  if (!type || !MODEL_FILE_TYPES.includes(type))
    return "Choose an STL, 3MF or OBJ file.";
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0)
    return "This file is empty. Choose another one.";
  if (sizeBytes > MODEL_FILE_MAX_BYTES)
    return "This file is over 100 MB. Choose a smaller one.";
  return undefined;
}

/**
 * A short-lived link to upload one model file straight to storage, so large
 * files never pass through this server. The size and type are signed in.
 */
export async function prepareModelUpload(file: {
  name: string;
  sizeBytes: number;
}): Promise<ActionResult<ModelUpload>> {
  const user = await signedInUser();
  const error = modelFileError(file.name, file.sizeBytes);
  if (error) return fail("invalid_input", error);
  const key = `${modelFilePrefix(user.id)}${crypto.randomUUID()}.${modelFileType(file.name)}`;
  const url = await getSignedUrl(
    photoStore,
    new PutObjectCommand({
      Bucket: MODEL_FILE_BUCKET,
      Key: key,
      ContentType: MODEL_FILE_CONTENT_TYPE,
      ContentLength: file.sizeBytes,
      // Write-once: the link can't replace the file after it's measured or sent
      IfNoneMatch: "*",
    }),
    { expiresIn: MODEL_FILE_LINK_SECONDS },
  );
  return {
    ok: true,
    data: {
      key,
      url,
      headers: {
        "Content-Type": MODEL_FILE_CONTENT_TYPE,
        "If-None-Match": "*",
      },
    },
  };
}

/**
 * Logs an upload that storage refused or that never arrived, with storage's
 * error code (such as SignatureDoesNotMatch), so failures show in the logs.
 */
export async function logModelUploadFailure(failure: {
  status: number;
  code?: string;
  sizeBytes: number;
}) {
  const user = await signedInUser();
  console.error("[uploads] a model file didn't upload", {
    userId: user.id,
    ...failure,
  });
}

/**
 * The uploaded file as stored, if it is this customer's and passes the checks.
 * The size comes from storage, not the client; a file over the limit is deleted.
 */
async function uploadedFile(
  userId: string,
  file: UploadedFile,
): Promise<UploadedFile | null> {
  const name = file.name.trim().slice(0, 200);
  if (
    !file.key.startsWith(modelFilePrefix(userId)) ||
    file.key.includes("..") ||
    !name ||
    /[\\/]/.test(name) ||
    modelFileError(name, 1)
  )
    return null;
  const head = await photoStore
    .send(new HeadObjectCommand({ Bucket: MODEL_FILE_BUCKET, Key: file.key }))
    .catch(() => null);
  const sizeBytes = head?.ContentLength;
  if (!sizeBytes) return null;
  if (sizeBytes > MODEL_FILE_MAX_BYTES) {
    await photoStore
      .send(
        new DeleteObjectCommand({ Bucket: MODEL_FILE_BUCKET, Key: file.key }),
      )
      .catch(() => {});
    return null;
  }
  return { key: file.key, name, sizeBytes };
}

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
  const o = makerRow(user.id, m);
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

export async function getOwnerNavCounts(): Promise<OwnerNavCounts> {
  const s = await readSnapshot();
  return {
    requests: requestRows(s).filter((o) => requestState(s, o) === "open")
      .length,
    activeJobs: jobRows(s).filter((o) =>
      ["accepted", "printing", "ready"].includes(jobStatus(s, o)),
    ).length,
  };
}

/**
 * Area shown to customers for a postal code, or null if it isn't one we cover
 * or Google can't find it.
 */
export async function getAreaForPostalCode(
  postalCode: string,
): Promise<string | null> {
  await signedInUser();
  const area = areaFor(postalCode);
  return area && (await locatePostalCode(postalCode)) ? area : null;
}

function areaFor(postalCode: string) {
  if (!/^\d{6}$/.test(postalCode)) return null;
  return POSTAL_SECTOR_AREA[postalCode.slice(0, 2)] ?? null;
}

/** Evening pickup windows an owner can offer, starting tomorrow. */
export async function getPickupWindowOptions(): Promise<string[]> {
  const fmt = new Intl.DateTimeFormat("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Singapore",
  });
  await io();
  return [1, 2, 3].map((n) => {
    const label = fmt.format(new Date(Date.now() + n * DAY_MS));
    return `${label}, ${n === 2 ? "7–10 pm" : "6–9 pm"}`;
  });
}

// ---------- writes (called only from ../actions.ts) ----------

/** Highest total a maker can give for one order: S$ 10,000. */
const MAX_TOTAL_CENTS = 1_000_000;
/** Longest note a maker can add to their total. */
const NOTE_MAX = 300;
/** Highest single rate: S$ 1,000. */
const MAX_RATE_CENTS = 100_000;

type Tx = Parameters<Parameters<typeof postgres.transaction>[0]>[0];

/**
 * Locks the order for the rest of the transaction and returns it as it is
 * now, so checks that race (accepting, paying, releasing) see the latest state.
 */
async function lockOrder(tx: Tx, id: string) {
  const [current] = await tx
    .select()
    .from(orderTable)
    .where(eq(orderTable.id, id))
    .for("update");
  return current;
}

/**
 * Moves the order to `status` and adds the event, but only if it is still in
 * one of `from` (and matches `also`). False if someone changed it first.
 */
async function setStatus(
  tx: Tx,
  id: string,
  from: OrderStatus[],
  status: OrderStatus,
  at: Date,
  set: Partial<typeof orderTable.$inferInsert> = {},
  also?: SQL,
) {
  const moved = await tx
    .update(orderTable)
    .set({ ...set, status, updatedAt: at })
    .where(and(eq(orderTable.id, id), inArray(orderTable.status, from), also))
    .returning({ id: orderTable.id });
  if (moved.length === 0) return false;
  await tx.insert(orderEvents).values({ orderId: id, status, at });
  return true;
}

/** A message from Tinkroo in the chat with that owner, if there is one. */
async function postSystem(
  tx: Tx,
  s: Snapshot,
  orderId: string,
  ownerId: string,
  text: string,
  at = new Date(),
) {
  if (!s.chats.some((c) => c.orderId === orderId && c.ownerId === ownerId))
    return;
  await tx.insert(orderChatMessages).values({
    orderId,
    makerUserId: ownerId,
    text,
    createdAt: at,
  });
}

/** Turns the chat with that owner read-only. */
async function closeChat(tx: Tx, orderId: string, ownerId: string, at: Date) {
  await tx
    .update(orderChats)
    .set({ closedAt: at })
    .where(
      and(eq(orderChats.orderId, orderId), eq(orderChats.makerUserId, ownerId)),
    );
}

/** Marks the order's payment for a full refund; settlePayments issues it after the commit. */
async function refundDue(tx: Tx, orderId: string) {
  await tx
    .update(orderPayments)
    .set({ refundStatus: "due" })
    .where(
      and(
        eq(orderPayments.orderId, orderId),
        eq(orderPayments.status, "succeeded"),
        isNull(orderPayments.refundStatus),
      ),
    );
}

const dayLabel = (at = new Date()) =>
  new Intl.DateTimeFormat("en-SG", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Singapore",
  }).format(at);

const timeLabel = (at = new Date()) =>
  new Intl.DateTimeFormat("en-SG", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Singapore",
  }).format(at);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// customer

const myOrderRow = (s: Snapshot, id: string) =>
  s.orders.find((o) => o.id === id && o.customerId === s.me);

/** Most owners a customer can choose for a new request, and when choosing again. */
const MAX_MAKERS_FIRST = 3;
const MAX_MAKERS_AGAIN = 5;

/** Why this owner can't print every line, in the customer's words. */
function customerReason(lines: LineRow[], owner: OwnerRow) {
  for (const line of lines) {
    const check = lineCheck(line, owner);
    const material =
      MATERIALS.find((m) => m.id === line.material)?.name ?? line.material;
    if (!check.fits) return `${line.name} too big for printer`;
    if (!check.inStock) {
      const hasMaterial = owner.stock.some(
        (st) => st.material === line.material && st.colourIds.length > 0,
      );
      return hasMaterial
        ? `No ${material} ${COLOURS[line.colourId]?.name ?? line.colourId}`
        : `No ${material}`;
    }
  }
  return undefined;
}

/** Everyone this person blocked, or who blocked them. */
async function blockedWith(userId: string) {
  const rows = await postgres
    .select()
    .from(blockedUsers)
    .where(
      or(
        eq(blockedUsers.userId, userId),
        eq(blockedUsers.blockedUserId, userId),
      ),
    );
  return new Set(
    rows.map((b) => (b.userId === userId ? b.blockedUserId : b.userId)),
  );
}

/** How many jobs each of these Makers accepted and hasn't finished. */
async function countOpenJobs(makerIds: string[]) {
  if (makerIds.length === 0) return new Map<string | null, number>();
  const rows = await postgres
    .select({ id: orderTable.makerUserId, n: count() })
    .from(orderTable)
    .where(
      and(
        inArray(orderTable.makerUserId, makerIds),
        inArray(orderTable.status, ["accepted", "printing", "ready"]),
        // Handed over: only the customer's confirmation is left
        isNull(orderTable.handedOverAt),
      ),
    )
    .groupBy(orderTable.makerUserId);
  return new Map(rows.map((r) => [r.id, r.n]));
}

/**
 * Live Makers (taking requests, not suspended, payouts on) for this customer,
 * nearest first, never the customer themself. Makers hidden by their own
 * settings or by a block are left out without a word.
 */
async function nearbyMakers(
  s: Snapshot,
  customerId: string,
  lines: LineRow[],
  exclude: string[],
  postalCode: string,
  estimateState: NearbyMakers["estimateState"] = measuredState(lines),
): Promise<NearbyMakers> {
  const from = await locatePostalCode(postalCode);
  if (!from) throw new Error("Pickup postal code not found");
  const records = await postgres.query.makerProfiles.findMany({
    where: {
      acceptingJobs: true,
      suspendedAt: { isNull: true },
      payoutsStatus: "active",
      userId: { ne: customerId },
    },
    with: MAKER_WITH,
  });
  const live = records.filter(
    (m) => m.printers.length > 0 && !exclude.includes(m.userId),
  );
  await withMakers(s, live);
  const [distances, [customer], blocked, openJobs] = await Promise.all([
    Promise.all(live.map((m) => makerDistance(m.postalCode, from))),
    postgres
      .select({ travelKm: userSettings.travelKm })
      .from(userSettings)
      .where(eq(userSettings.userId, customerId)),
    blockedWith(customerId),
    countOpenJobs(live.filter((m) => m.maxJobs !== null).map((m) => m.userId)),
  ]);
  const now = new Date();
  const travelKm = customer?.travelKm ?? null;
  const { pieces } = totals(lines);
  let canPrintFurther = false;
  const nearby = live
    .flatMap((m, i) => {
      const km = distances[i];
      // A Maker whose pickup can't be placed isn't shown
      if (km === null) return [];
      const reason = customerReason(lines, ownerRow(s, m.userId));
      const match = matchMaker(m, {
        now,
        distanceKm: km,
        pieces,
        estimateCents: estimateFor(s, m.userId, lines)?.cents,
        openJobs: openJobs.get(m.userId) ?? 0,
        isBlocked: blocked.has(m.userId),
        travelKm,
      });
      if (match === "tooFar" && !reason) canPrintFurther = true;
      return match === "offered"
        ? [{ reason, maker: maker(s, m.userId, km) }]
        : [];
    })
    .sort((a, b) => a.maker.distanceKm - b.maker.distanceKm);
  const eligible = nearby.filter((n) => !n.reason).map((n) => n.maker);
  const estimates: Record<string, PriceEstimate> = {};
  if (estimateState === "ready")
    for (const m of eligible) {
      const e = estimateFor(s, m.id, lines);
      // The customer sees the range, not the maker's rates
      if (e)
        estimates[m.id] = {
          cents: e.cents,
          lowCents: e.lowCents,
          highCents: e.highCents,
        };
    }
  return {
    eligible,
    ineligible: nearby.flatMap(({ maker, reason }) =>
      reason ? [{ maker, reason }] : [],
    ),
    estimateState,
    estimates: estimateState === "ready" ? estimates : undefined,
    onlyBeyondKm:
      eligible.length === 0 && canPrintFurther
        ? (travelKm ?? undefined)
        : undefined,
  };
}

/** This maker's estimate for the lines, if they have prices and every line is measured. */
function estimateFor(s: Snapshot, ownerId: string, lines: LineRow[]) {
  const prices = ownerRow(s, ownerId).prices;
  return prices && makerEstimate(prices, lines);
}

/** Order lines carry their measurements; one without can't be estimated. */
const measuredState = (lines: LineRow[]): NearbyMakers["estimateState"] =>
  lines.every(isMeasured) ? "ready" : "unavailable";

/** A cart line's measurement, as the customer sees it. Unset with no file. */
function lineMeasure(row: {
  fileKey: string | null;
  measureState: "measuring" | "done" | "failed" | null;
  gramsEach: number | null;
  minutesEach: number | null;
}): LineMeasure | undefined {
  if (!row.fileKey) return undefined;
  if (
    row.measureState === "done" &&
    row.gramsEach !== null &&
    row.minutesEach !== null
  )
    return {
      state: "done",
      gramsEach: row.gramsEach,
      minutesEach: row.minutesEach,
    };
  // A file added before measuring started counts as not measured
  return { state: row.measureState === "measuring" ? "measuring" : "failed" };
}

/**
 * Each line's measurement, from this customer's cart line with the same file
 * in the same material. Unset when there is no such line.
 */
async function cartMeasures(
  userId: string,
  lines: { fileKey?: string; material: MaterialId }[],
): Promise<(LineMeasure | undefined)[]> {
  const keys = lines.flatMap((l) => (l.fileKey ? [l.fileKey] : []));
  const rows =
    keys.length === 0
      ? []
      : await postgres.query.customerCartLines.findMany({
          where: { userId, fileKey: { in: keys } },
        });
  return lines.map((l) => {
    const row = rows.find(
      (r) => r.fileKey === l.fileKey && r.material === l.material,
    );
    return row && lineMeasure(row);
  });
}

function measuresState(
  measures: (LineMeasure | undefined)[],
): NearbyMakers["estimateState"] {
  if (measures.some((m) => !m || m.state === "failed")) return "unavailable";
  return measures.some((m) => m?.state === "measuring") ? "measuring" : "ready";
}

const isMeasured = (l: LineRow) =>
  l.gramsEach !== undefined && l.minutesEach !== undefined;

/**
 * An order's lines. One sent before its measurement finished takes it from
 * the cart, if the line is still there and measured now.
 */
async function measuredOrderLines(userId: string, lines: LineRow[]) {
  if (lines.every(isMeasured)) return lines;
  const measured = await measuredLines(userId, lines);
  return lines.map((l, i) => (isMeasured(l) ? l : measured.lines[i]));
}

/** The lines with Tinkroo's measurements in place of whatever was sent. */
async function measuredLines(userId: string, lines: LineRow[]) {
  const measures = await cartMeasures(
    userId,
    lines.map((l) => ({
      fileKey: l.files[0]?.storageKey,
      material: l.material,
    })),
  );
  return {
    state: measuresState(measures),
    lines: lines.map((l, i) => {
      const m = measures[i];
      return {
        ...l,
        gramsEach: m?.state === "done" ? m.gramsEach : undefined,
        minutesEach: m?.state === "done" ? m.minutesEach : undefined,
      };
    }),
  };
}

function toLineRow(line: NewRequestLine, index: number): LineRow {
  return {
    id: `l${index + 1}`,
    // Also the order's title, which goes into alerts and email subjects
    name: line.name.trim().slice(0, MODEL_NAME_MAX).trim(),
    material: line.material,
    colourId: line.colourId,
    quantity: line.quantity,
    sizeMm: line.sizeMm,
    gramsEach: line.gramsEach,
    minutesEach: line.minutesEach,
    sourceUrl: line.sourceUrl,
    files: line.file
      ? [
          {
            name: line.file.name,
            sizeBytes: line.file.sizeBytes,
            storageKey: line.file.key,
          },
        ]
      : [],
    note: line.note,
  };
}

/** Owners asked before, in this round, or who released it: never asked again. */
const alreadyAsked = (row: OrderRow) => [
  ...new Set([
    ...row.askedBefore,
    ...row.candidates.map((c) => c.ownerId),
    ...row.releases.map((r) => r.ownerId),
  ]),
];

/** Owners who can print a cart, or an expired or released order. */
export async function listNearbyMakers(
  input: ({ orderId: string } | { lines: NewRequestLine[] }) & {
    postalCode: string;
  },
): Promise<NearbyMakers | null> {
  if ("orderId" in input) {
    const s = await loadSnapshot(input.orderId);
    const row = myOrderRow(s, input.orderId);
    return row
      ? nearbyMakers(
          s,
          s.me,
          await measuredOrderLines(s.me, row.lines),
          alreadyAsked(row),
          input.postalCode,
        )
      : null;
  }
  // The cart can't hold this many, so no page or screen sends it
  if (input.lines.length > CART_LINES_MAX) return null;
  const s = await baseSnapshot();
  const measured = await measuredLines(s.me, input.lines.map(toLineRow));
  return nearbyMakers(
    s,
    s.me,
    measured.lines,
    [],
    input.postalCode,
    measured.state,
  );
}

const newRequestPush = (id: string, models: number, area: string): Push => ({
  kind: "newRequest",
  title: `New print request in ${area}`,
  body: `The request has ${plural(models, "model")}. If you can do this work, accept the request in less than 24 hours.`,
  url: `/jobs/request/${id}`,
});

/** Expires this request on time. Without it, the next read does. */
function expireLater(expiresAt: Date) {
  after(() =>
    start(expireRequest, [expiresAt]).catch((error) =>
      console.error("[orders] couldn't start the expiry timer", error),
    ),
  );
}

/** Sends the whole cart as one request to up to 3 owners. */
export async function sendRequest(input: {
  lines: NewRequestLine[];
  ownerIds: string[];
  postalCode: string;
}): Promise<ActionResult<{ id: string }>> {
  if (input.lines.length === 0)
    return fail("invalid_input", "Your cart is empty.");
  if (input.lines.length > CART_LINES_MAX)
    return fail(
      "invalid_input",
      `You can request up to ${CART_LINES_MAX} models at a time.`,
    );
  if (input.lines.some((l) => l.note && l.note.length > LINE_NOTE_MAX))
    return fail(
      "invalid_input",
      `Keep each note to ${LINE_NOTE_MAX} characters.`,
    );
  if (input.lines.some((l) => !Object.hasOwn(COLOURS, l.colourId)))
    return fail("invalid_input", "Pick one of the colours on offer.");
  const ownerIds = [...new Set(input.ownerIds)];
  if (ownerIds.length === 0 || ownerIds.length > MAX_MAKERS_FIRST)
    return fail("invalid_input", `Choose 1 to ${MAX_MAKERS_FIRST} Makers.`);
  const postalCode = input.postalCode.trim();
  const area = areaFor(postalCode);
  if (!area) return fail("invalid_input", "Enter your 6-digit postal code.");
  const s = await baseSnapshot();
  if (input.lines.some((l) => !l.file))
    return fail(
      "invalid_input",
      "Add the model file for every model in your cart.",
    );
  const files = await Promise.all(
    input.lines.map((l) => l.file && uploadedFile(s.me, l.file)),
  );
  if (files.some((f) => !f))
    return fail(
      "invalid_input",
      "One of your model files didn't upload. Add it again from your cart.",
    );
  const measured = await measuredLines(
    s.me,
    input.lines
      .map((l, i) => ({ ...l, file: files[i] ?? undefined }))
      .map(toLineRow),
  );
  const lines = measured.lines;
  const { eligible, estimateState } = await nearbyMakers(
    s,
    s.me,
    lines,
    [],
    postalCode,
    measured.state,
  );
  if (ownerIds.some((id) => !eligible.some((m) => m.id === id)))
    return fail(
      "invalid_input",
      "One of those Makers can't take this order. Choose again.",
    );
  const kmTo = (id: string) =>
    eligible.find((m) => m.id === id)?.distanceKm ?? 0;
  const at = new Date();
  const expiresAt = new Date(at.getTime() + DAY_MS);
  const id = await postgres.transaction(async (tx) => {
    const [order] = await tx
      .insert(orderTable)
      .values({
        customerUserId: s.me,
        title:
          lines.length > 1
            ? `${lines[0].name} and ${lines.length - 1} more`
            : lines[0].name,
        pickupArea: area,
        travel: "km5",
        status: "requested",
        sentAt: at,
        expiresAt,
        createdAt: at,
        updatedAt: at,
      })
      .returning({ id: orderTable.id });
    await tx
      .insert(orderEvents)
      .values({ orderId: order.id, status: "requested", at });
    for (const [position, line] of lines.entries()) {
      const [saved] = await tx
        .insert(orderLines)
        .values({
          orderId: order.id,
          position,
          name: line.name,
          material: line.material,
          colourId: line.colourId,
          quantity: line.quantity,
          sizeMm: line.sizeMm ?? null,
          gramsEach: line.gramsEach ?? null,
          minutesEach: line.minutesEach ?? null,
          sourceUrl: line.sourceUrl ?? null,
          note: line.note ?? null,
        })
        .returning({ id: orderLines.id });
      if (line.files.length > 0)
        await tx.insert(orderLineFiles).values(
          line.files.map((f) => ({
            lineId: saved.id,
            name: f.name,
            sizeBytes: f.sizeBytes,
            storageKey: f.storageKey ?? null,
          })),
        );
    }
    await tx.insert(orderCandidates).values(
      ownerIds.map((makerUserId) => ({
        orderId: order.id,
        round: 1,
        makerUserId,
        state: "waiting" as const,
        distanceKm: kmTo(makerUserId),
        estimate:
          estimateState === "ready"
            ? (estimateFor(s, makerUserId, lines) ?? null)
            : null,
      })),
    );

    return order.id;
  });
  expireLater(expiresAt);
  notify(ownerIds, newRequestPush(id, lines.length, area));
  return { ok: true, data: { id } };
}

/**
 * Starts the order's next round with these Makers. False if someone changed
 * the order first: only one caller can start each round.
 */
async function sendRound(
  s: Snapshot,
  row: OrderRow,
  from: OrderStatus[],
  round: {
    lines: LineRow[];
    makerIds: string[];
    area: string;
    nearby: NearbyMakers;
  },
  also?: SQL,
) {
  const { lines, makerIds, area, nearby } = round;
  const at = new Date();
  const expiresAt = new Date(at.getTime() + DAY_MS);
  const next = row.round + 1;
  const sent = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      row.id,
      from,
      "requested",
      at,
      {
        round: next,
        sentAt: at,
        expiresAt,
        pickupArea: area,
      },
      and(eq(orderTable.round, row.round), also),
    );
    if (!moved) return false;
    await tx
      .update(orderCandidates)
      .set({ state: "expired" })
      .where(
        and(
          eq(orderCandidates.orderId, row.id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    for (const [i, line] of lines.entries())
      if (line.id && isMeasured(line) && !isMeasured(row.lines[i]))
        await tx
          .update(orderLines)
          .set({ gramsEach: line.gramsEach, minutesEach: line.minutesEach })
          .where(eq(orderLines.id, line.id));
    await tx.insert(orderCandidates).values(
      makerIds.map((makerUserId) => ({
        orderId: row.id,
        round: next,
        makerUserId,
        state: "waiting" as const,
        distanceKm:
          nearby.eligible.find((m) => m.id === makerUserId)?.distanceKm ?? 0,
        estimate:
          nearby.estimateState === "ready"
            ? (estimateFor(s, makerUserId, lines) ?? null)
            : null,
      })),
    );
    return true;
  });
  if (sent) expireLater(expiresAt);
  return sent;
}

/** Sends an expired or released order to up to 5 new owners. */
export async function chooseMakersAgain(
  id: string,
  ownerIds: string[],
  postalCode: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "expired" && row.status !== "released")
    return fail("invalid_state", "This order is already with a Maker.");
  const chosen = [...new Set(ownerIds)];
  if (chosen.length === 0 || chosen.length > MAX_MAKERS_AGAIN)
    return fail("invalid_input", `Choose 1 to ${MAX_MAKERS_AGAIN} Makers.`);
  const code = postalCode.trim();
  const area = areaFor(code);
  if (!area) return fail("invalid_input", "Enter your 6-digit postal code.");
  const lines = await measuredOrderLines(s.me, row.lines);
  const nearby = await nearbyMakers(s, s.me, lines, alreadyAsked(row), code);
  if (chosen.some((ownerId) => !nearby.eligible.some((m) => m.id === ownerId)))
    return fail(
      "invalid_input",
      "One of those Makers can't take this order. Choose again.",
    );
  const sent = await sendRound(s, row, ["expired", "released"], {
    lines,
    makerIds: chosen,
    area,
    nearby,
  });
  if (sent) notify(chosen, newRequestPush(id, row.lines.length, area));
  return sent
    ? ok
    : fail("invalid_state", "This order is already with a Maker.");
}

export async function cancelOrder(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const cancellable: OrderStatus[] = [
    "requested",
    "expired",
    "released",
    "accepted",
    "printing",
  ];
  if (!cancellable.includes(row.status))
    return fail("invalid_state", "This order can't be cancelled now.");
  const at = new Date();
  const cancelled = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    const moved = await setStatus(tx, id, cancellable, "cancelled", at, {
      cancelledAt: at,
    });
    if (!moved) return false;
    await tx
      .update(orderCandidates)
      .set({ state: "cleared" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, current.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    if (current.makerUserId) {
      await closeChat(tx, id, current.makerUserId, at);
      await refundDue(tx, id);
      await postSystem(
        tx,
        s,
        id,
        current.makerUserId,
        `${userRow(s, row.customerId).firstName} cancelled the order · ${dayLabel(at)} ${timeLabel(at)}`,
        at,
      );
    }
    return true;
  });
  if (!cancelled)
    return fail("invalid_state", "This order can't be cancelled now.");
  notify([row.ownerId], {
    kind: "customerCancelled",
    title: `${userRow(s, row.customerId).firstName} cancelled the order · ${row.title}`,
    body: "If you started the print, you can stop it.",
    url: `/jobs/${id}`,
  });
  await settlePayments(id);
  return ok;
}

/** The customer confirms they collected every piece. */
export async function confirmCollected(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "ready" || !row.handedOverAt)
    return fail("invalid_state", "The owner hasn't handed this over yet.");
  const at = new Date();
  const collected = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      id,
      ["ready"],
      "collected",
      at,
      { collectedAt: at },
      isNotNull(orderTable.handedOverAt),
    );
    if (!moved) return false;
    if (row.ownerId)
      await postSystem(
        tx,
        s,
        id,
        row.ownerId,
        `${userRow(s, row.customerId).firstName} marked the order collected · ${dayLabel(at)} ${timeLabel(at)}`,
        at,
      );
    return true;
  });
  return collected
    ? ok
    : fail("invalid_state", "The owner hasn't handed this over yet.");
}

/** Longest comment on a rating. */
const RATING_COMMENT_MAX = 500;

/** Rate the maker of a collected order, once. */
export async function rateOrder(
  id: string,
  input: RatingInput,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "collected" || !row.ownerId)
    return fail("invalid_state", "You can rate your Maker after you collect.");
  if (row.rating)
    return fail("invalid_state", "You've already rated this order.");
  if (!Number.isInteger(input.stars) || input.stars < 1 || input.stars > 5)
    return fail("invalid_input", "Choose 1 to 5 stars.");
  if (input.tags.some((t) => !RATING_TAGS.includes(t)))
    return fail("invalid_input", "Choose from the tags shown.");
  const comment = input.comment?.trim();
  if (comment && comment.length > RATING_COMMENT_MAX)
    return fail(
      "invalid_input",
      `Keep your comment under ${RATING_COMMENT_MAX} characters.`,
    );
  const rated = await postgres
    .update(orderTable)
    .set({
      ratingStars: input.stars,
      ratingTags: [...new Set(input.tags)],
      ratingComment: comment || null,
      ratedAt: new Date(),
    })
    .where(
      and(
        eq(orderTable.id, id),
        eq(orderTable.status, "collected"),
        isNull(orderTable.ratedAt),
      ),
    )
    .returning({ id: orderTable.id });
  return rated.length
    ? ok
    : fail("invalid_state", "You've already rated this order.");
}

/**
 * Opens payment for an accepted order: the Maker's total plus the service fee,
 * as a Stripe destination charge. The browser or app shows Stripe's payment
 * form with the client secret; only Stripe's copy marks it paid.
 */
export async function startPayment(id: string): Promise<
  ActionResult<{
    clientSecret: string;
    publishableKey: string;
    savedCards?: SavedCardsSession;
  }>
> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  const notWaiting = fail(
    "invalid_state",
    "This order isn't waiting for payment.",
  );
  if (row.status !== "accepted" || !row.quote || !row.ownerId)
    return notWaiting;
  if (row.payment) return fail("invalid_state", "You've already paid.");
  const [current] = await postgres
    .select({
      status: orderTable.status,
      makerUserId: orderTable.makerUserId,
      acceptedAt: orderTable.acceptedAt,
      quoteTotalCents: orderTable.quoteTotalCents,
    })
    .from(orderTable)
    .where(eq(orderTable.id, id));
  if (
    current?.status !== "accepted" ||
    !current.makerUserId ||
    !current.acceptedAt ||
    current.quoteTotalCents === null
  )
    return notWaiting;
  if (Date.now() >= current.acceptedAt.getTime() + PAY_WITHIN_MS)
    return fail("invalid_state", "The time to pay for this order has ended.");
  try {
    const started = await preparePayment({
      orderId: id,
      customerUserId: s.me,
      makerUserId: current.makerUserId,
      acceptedAt: current.acceptedAt,
      quoteCents: current.quoteTotalCents,
      serviceFeeCents: SERVICE_FEE_CENTS,
    });
    if (started.kind === "paid")
      return fail("invalid_state", "You've already paid.");
    if (started.kind === "processing")
      return fail(
        "invalid_state",
        "Your payment is still going through. Check back in a minute.",
      );
    // The order can go back while Stripe answers: never hand out a payment
    // form for an order that's gone
    const [still] = await postgres
      .select({ id: orderTable.id })
      .from(orderTable)
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "accepted"),
          eq(orderTable.acceptedAt, current.acceptedAt),
        ),
      );
    if (!still) {
      // Only this Maker's payment: the next Maker's may be open by now
      await settlePayments(id, current.makerUserId);
      return notWaiting;
    }
    return {
      ok: true,
      data: {
        clientSecret: started.clientSecret,
        publishableKey: started.publishableKey,
        savedCards: started.savedCards,
      },
    };
  } catch (error) {
    if (error instanceof PaymentError)
      return fail("invalid_state", error.message);
    console.error("[stripe] couldn't start payment", { orderId: id }, error);
    return fail("unavailable", "Couldn't start the payment. Try again.");
  }
}

/**
 * Re-reads the payment from Stripe straight after the customer pays, so the
 * order shows as paid without waiting for the webhook.
 */
export async function confirmPayment(
  id: string,
): Promise<ActionResult<{ paid: boolean }>> {
  const s = await loadSnapshot(id);
  if (!myOrderRow(s, id)) return fail("not_found", "Order not found.");
  const intentId = await latestPaymentIntentId(id);
  if (!intentId) return fail("invalid_state", "There's no payment to check.");
  try {
    await syncPayment(intentId);
  } catch (error) {
    console.error(`[stripe] couldn't check payment ${intentId}`, error);
    return fail("unavailable", "Couldn't check the payment. Try again.");
  }
  const [paid] = await postgres
    .select({ id: orderPayments.id })
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.stripePaymentIntentId, intentId),
        eq(orderPayments.status, "succeeded"),
        isNull(orderPayments.refundStatus),
      ),
    );
  return { ok: true, data: { paid: !!paid } };
}

/** After an order leaves "accepted": stop unpaid payments and refund paid ones. */
async function settlePayments(id: string, makerUserId?: string) {
  try {
    await cancelOpenPayments(id, makerUserId);
    await issueRefunds(id);
  } catch (error) {
    // Refunds left "due" are tried again on the next sync or refund call
    console.error("[stripe] couldn't settle payments", { orderId: id }, error);
  }
}

/** The customer turns down the maker's price; the order goes back to choosing makers. */
export async function declinePrice(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (row.status !== "accepted" || !row.ownerId)
    return fail("invalid_state", "This order isn't waiting for payment.");
  if (row.payment)
    return fail(
      "invalid_state",
      "You've paid, so the price can't be declined.",
    );
  const ownerId = row.ownerId;
  const at = new Date();
  const result = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    if (current.status !== "accepted" || current.makerUserId !== ownerId)
      return fail("invalid_state", "This order isn't waiting for payment.");
    const paid = await tx
      .select({ id: orderPayments.id })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          eq(orderPayments.status, "succeeded"),
          isNull(orderPayments.refundStatus),
        ),
      );
    if (paid.length > 0)
      return fail(
        "invalid_state",
        "You've paid, so the price can't be declined.",
      );
    await backToCustomer(tx, current, ownerId, at, {
      reason: "You declined the price",
      note: `${userRow(s, row.customerId).firstName} declined the price`,
    });
    return ok;
  });
  if (result.ok) {
    // A payment form left open can't be paid now
    await settlePayments(id);
    notify([ownerId], {
      kind: "customerCancelled",
      title: `${userRow(s, row.customerId).firstName} did not accept your price · ${row.title}`,
      body: "The order stopped. Do not start the print.",
      url: `/jobs/${id}`,
    });
  }
  return result;
}

/** Takes an accepted, unpaid order from its Maker, for the customer to choose again. */
async function backToCustomer(
  tx: Tx,
  order: typeof orderTable.$inferSelect,
  ownerId: string,
  at: Date,
  /** Why, as saved with the release, and what the chat says. */
  { reason, note }: { reason: string; note: string },
) {
  await setStatus(tx, order.id, ["accepted"], "released", at, {
    makerUserId: null,
    readyOn: null,
    quoteTotalCents: null,
    quoteNote: null,
    collectionCode: null,
    acceptedAt: null,
  });
  await tx.insert(orderReleases).values({
    orderId: order.id,
    makerUserId: ownerId,
    reason,
    at,
    acceptedAt: order.acceptedAt,
    byCustomer: true,
  });
  await closeChat(tx, order.id, ownerId, at);
  await tx.insert(orderChatMessages).values({
    orderId: order.id,
    makerUserId: ownerId,
    text: `${note} · ${dayLabel(at)} ${timeLabel(at)}`,
    createdAt: at,
  });
}

/**
 * An order still waiting for payment since `acceptedAt`, after asking Stripe:
 * someone can pay and close the page before we hear of it. Throws when Stripe
 * can't be reached, so nobody loses an order they paid for.
 */
async function waitingForPayment(id: string, acceptedAt: Date) {
  const waiting = and(
    eq(orderTable.id, id),
    eq(orderTable.status, "accepted"),
    eq(orderTable.acceptedAt, acceptedAt),
  );
  const [before] = await postgres
    .select({ id: orderTable.id })
    .from(orderTable)
    .where(waiting);
  if (!before) return null;
  const open = await postgres
    .select({ intentId: orderPayments.stripePaymentIntentId })
    .from(orderPayments)
    .where(
      and(
        eq(orderPayments.orderId, id),
        inArray(orderPayments.status, [
          "requires_payment",
          "processing",
          "failed",
        ]),
      ),
    );
  for (const { intentId } of open) if (intentId) await syncPayment(intentId);
  const [[order], payments] = await Promise.all([
    postgres.select().from(orderTable).where(waiting),
    postgres
      .select({ status: orderPayments.status })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          inArray(orderPayments.status, ["succeeded", "processing"]),
          isNull(orderPayments.refundStatus),
        ),
      ),
  ]);
  if (!order || payments.some((p) => p.status === "succeeded")) return null;
  return { order, isProcessing: payments.length > 0 };
}

/** Reminds a customer who hasn't paid, a few hours before the time to pay ends. */
export async function remindToPay(id: string, acceptedAt: Date) {
  const waiting = await waitingForPayment(id, acceptedAt);
  if (!waiting || waiting.isProcessing) return;
  const { order } = waiting;
  const payBy = new Date(acceptedAt.getTime() + PAY_WITHIN_MS);
  notify([order.customerUserId], {
    kind: "accepted",
    title: `Pay for your order · ${order.title}`,
    body: `Pay before ${formatDateTime(payBy.toISOString())}. If you do not pay, the order stops.`,
    url: `/orders/${id}`,
  });
}

/**
 * Sends an order back to the customer when it isn't paid in time. Safe by
 * several at once: only one of them moves it and tells people.
 */
export async function releaseUnpaid(
  id: string,
  acceptedAt: Date,
): Promise<"processing" | undefined> {
  if (Date.now() < acceptedAt.getTime() + PAY_WITHIN_MS) return;
  const waiting = await waitingForPayment(id, acceptedAt);
  if (!waiting) return;
  if (waiting.isProcessing) return "processing";
  const { customerUserId, makerUserId, title } = waiting.order;
  if (!makerUserId) return;
  // First, while a failure can still be tried again: an order that's gone must
  // not have a payment form someone can still pay
  await cancelOpenPayments(id, makerUserId);
  const [customer] = await loadPeople([customerUserId]);
  const at = new Date();
  const released = await postgres.transaction(async (tx) => {
    // Locks the order, so a payment arriving now waits and is refunded
    const current = await lockOrder(tx, id);
    if (
      current?.status !== "accepted" ||
      current.makerUserId !== makerUserId ||
      current.acceptedAt?.getTime() !== acceptedAt.getTime()
    )
      return;
    const payments = await tx
      .select({ status: orderPayments.status })
      .from(orderPayments)
      .where(
        and(
          eq(orderPayments.orderId, id),
          eq(orderPayments.makerUserId, makerUserId),
          ne(orderPayments.status, "canceled"),
          isNull(orderPayments.refundStatus),
        ),
      );
    if (payments.some((p) => p.status === "succeeded")) return;
    // Couldn't be cancelled, so it might still be paid
    if (payments.length > 0) return "processing";
    await backToCustomer(tx, current, makerUserId, at, {
      reason: UNPAID,
      note: `${customer.firstName} did not pay in 24 hours`,
    });
    return "released";
  });
  if (released !== "released") return released;
  notify([customerUserId], {
    kind: "requestEnded",
    title: `You did not pay in 24 hours · ${title}`,
    body: "The order stopped. You can select other Makers.",
    url: `/orders/${id}`,
  });
  notify([makerUserId], {
    kind: "customerCancelled",
    title: `${customer.firstName} did not pay for the order · ${title}`,
    body: "The order stopped. Do not start the print.",
    url: `/jobs/${id}`,
  });
}

/**
 * Releases orders whose time to pay ended without their timer. After the
 * response, since it asks Stripe: the next look shows it.
 */
function releaseOverdue(rows: OrderRow[]) {
  const now = Date.now();
  for (const { id, status, payment, acceptedAt } of rows) {
    if (status !== "accepted" || payment || !acceptedAt) continue;
    const since = new Date(acceptedAt);
    if (now < since.getTime() + PAY_WITHIN_MS) continue;
    after(() =>
      releaseUnpaid(id, since).catch((error) =>
        console.error("[orders] couldn't release", { id }, error),
      ),
    );
  }
}

const REPORT_DETAILS_MAX = 1000;

/** Reports a problem with a paid order. The maker's payout is held while it's open. */
export async function reportProblem(
  id: string,
  reason: ReportReason,
  details?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myOrderRow(s, id);
  if (!row) return fail("not_found", "Order not found.");
  if (!row.payment || !row.ownerId)
    return fail("invalid_state", "You can report a problem once you've paid.");
  if (row.report)
    return fail("invalid_state", "You've already reported this order.");
  if (!REPORT_REASONS.includes(reason))
    return fail("invalid_input", "Choose what went wrong.");
  const text = details?.trim();
  if (reason === "other" && !text)
    return fail("invalid_input", "Tell us what went wrong.");
  if (text && text.length > REPORT_DETAILS_MAX)
    return fail(
      "invalid_input",
      `Keep it under ${REPORT_DETAILS_MAX} characters.`,
    );
  const ownerId = row.ownerId;
  const result = await postgres.transaction(async (tx) => {
    const reported = await tx
      .update(orderTable)
      .set({
        reportReason: reason,
        reportDetails: text || null,
        reportedAt: new Date(),
      })
      .where(and(eq(orderTable.id, id), isNull(orderTable.reportedAt)))
      .returning({ id: orderTable.id });
    if (reported.length === 0)
      return fail("invalid_state", "You've already reported this order.");
    await tx
      .update(orderChats)
      .set({ disputeOpen: true })
      .where(
        and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, ownerId)),
      );
    return ok;
  });
  if (result.ok)
    after(() =>
      sendEmails([
        { type: "report", to: "support", orderId: id },
        { type: "report", to: "customer", orderId: id },
      ]),
    );
  return result;
}

/** Marks every notification so far as read. */
export async function markNotificationsRead(): Promise<ActionResult> {
  const user = await signedInUser();
  const now = new Date();
  await postgres
    .insert(customerProfiles)
    .values({ userId: user.id, notificationsReadAt: now })
    .onConflictDoUpdate({
      target: customerProfiles.userId,
      set: { notificationsReadAt: now },
    });
  return ok;
}

/** This phone gets push notifications for the signed-in account. */
export async function registerPushToken(
  token: string,
  hasQuietChannel = false,
): Promise<ActionResult> {
  const user = await signedInUser();
  const values = {
    userId: user.id,
    sessionId: await signedInSessionId(),
    hasQuietChannel,
  };
  await postgres
    .insert(pushTokens)
    .values({ token, ...values })
    .onConflictDoUpdate({ target: pushTokens.token, set: values });
  return ok;
}

/** This phone stops getting them, e.g. on logging out. */
export async function unregisterPushToken(
  token: string,
): Promise<ActionResult> {
  const user = await signedInUser();
  await postgres
    .delete(pushTokens)
    .where(and(eq(pushTokens.token, token), eq(pushTokens.userId, user.id)));
  return ok;
}

// customer: Saved, cart and pickup postal code, kept in the account

const SAVED_PHOTO_BUCKET = "saved-photos";
/** Longest model name, as in the app and on the web. */
const MODEL_NAME_MAX = 80;
const CART_QTY_MAX = 20;
/** Models in one cart, and so in one request. */
const CART_LINES_MAX = 100;
const LINE_NOTE_MAX = 300;
const MODEL_LINK =
  /^https:\/\/(?:www\.printables\.com|makerworld\.com|www\.thingiverse\.com)\//;

const savedPhotoPrefix = (userId: string) => `customers/${userId}/saved/`;

function savedPhotoLink(key: string) {
  return getSignedUrl(
    photoStore,
    new GetObjectCommand({ Bucket: SAVED_PHOTO_BUCKET, Key: key }),
    { expiresIn: PHOTO_LINK_SECONDS },
  );
}

/** Saves a checked photo (a data URL) of a saved model and returns its key. */
async function storeSavedPhoto(userId: string, photo: string) {
  const match = /^data:(image\/(\w+));base64,(.+)$/.exec(photo);
  if (!match) throw new Error("Not a photo");
  const key = `${savedPhotoPrefix(userId)}${crypto.randomUUID()}.${match[2] === "jpeg" ? "jpg" : match[2]}`;
  await photoStore.send(
    new PutObjectCommand({
      Bucket: SAVED_PHOTO_BUCKET,
      Key: key,
      Body: Buffer.from(match[3], "base64"),
      ContentType: match[1],
    }),
  );
  return key;
}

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
  if (m.url && !MODEL_LINK.test(m.url))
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

/** Why a cart line can't be kept, if it can't. */
function cartLineError(line: Omit<CustomerCartLine, "model">) {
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
    !model.photoKey.includes("..")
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

/** Keeps the pickup postal code in the account. Returns its area. */
export async function setPickupPostalCode(
  postalCode: string,
): Promise<ActionResult<{ area: string }>> {
  const user = await signedInUser();
  const code = postalCode.trim();
  const area = areaFor(code);
  if (!area || !(await locatePostalCode(code)))
    return fail("invalid_input", "Enter your 6-digit postal code.");
  await postgres
    .insert(customerProfiles)
    .values({ userId: user.id, postalCode: code })
    .onConflictDoUpdate({
      target: customerProfiles.userId,
      set: { postalCode: code },
    });
  return { ok: true, data: { area } };
}

/**
 * Merges what a device kept before logging in into the account, once. Models
 * and lines already in the account win, and so does its postal code. Items
 * that don't pass the checks are skipped rather than failing the merge. A cart
 * that doesn't fit with the account's fails it, and nothing is saved.
 */
export async function mergeCustomerItems(
  items: LocalCustomerItems,
): Promise<ActionResult> {
  const user = await signedInUser();
  const cart = items.cart.flatMap((line) => {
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
  // Checked before anything is saved: on a failure the phone or browser keeps
  // its copy, still shows it and tries again later, so no model is lost
  if (cart.length > 0) {
    const kept = await postgres
      .select({ modelId: customerCartLines.modelId })
      .from(customerCartLines)
      .where(eq(customerCartLines.userId, user.id));
    const models = new Set([...kept, ...cart].map((line) => line.modelId));
    if (models.size > CART_LINES_MAX)
      return fail(
        "invalid_input",
        `Your cart is full. It holds up to ${CART_LINES_MAX} models.`,
      );
  }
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
  const savedRows = saved.filter((row) => row !== null);
  await postgres.transaction(async (tx) => {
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

// owner: requests

/** Atomic: the first owner to accept gets the whole order; the others are cleared. */
export async function acceptRequest(
  id: string,
  readyOn: string,
  quote: Quote,
): Promise<ActionResult<{ id: string }>> {
  const s = await loadSnapshot(id);
  const row = s.orders.find((o) => o.id === id);
  const mine = row && myCandidate(s, row);
  if (!row || !mine) return fail("not_found", "Request not found.");
  if (row.customerId === s.me)
    return fail("own_order", "You can't accept your own order.");
  if (row.ownerId === s.me)
    return fail("already_yours", "You've already accepted this order.");
  if (row.status === "cancelled")
    return fail("cancelled", "The customer cancelled this order.");
  if (row.status === "expired")
    return fail("expired", "This request expired before anyone accepted it.");
  if (row.status !== "requested" || mine.state === "cleared")
    return fail("taken", "Another owner accepted this first.");
  if (mine.state === "declined")
    return fail("invalid_state", "You declined this request.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(readyOn))
    return fail("invalid_input", "Choose when it will be ready.");
  if (
    !Number.isInteger(quote.totalCents) ||
    quote.totalCents <= 0 ||
    quote.totalCents > MAX_TOTAL_CENTS
  )
    return fail(
      "invalid_input",
      "Enter your total for this order, up to S$ 10,000.",
    );
  const note = quote.note?.trim();
  if (note && note.length > NOTE_MAX)
    return fail("invalid_input", `Keep the note under ${NOTE_MAX} characters.`);
  if (mine.estimate && quote.totalCents > mine.estimate.highCents && !note)
    return fail(
      "invalid_input",
      "Your total is above the customer’s estimate. Add a note saying what the extra is for.",
    );
  const reason = cantPrint(row, ownerRow(s, s.me));
  if (reason) return fail("no_stock", `${reason}.`);
  const settings = await requestSettingsRow(s.me);

  const at = new Date();
  const t = totals(row.lines);
  const customerId = row.customerId;
  const won = await postgres.transaction(async (tx) => {
    await lockPair(tx, s.me, customerId);
    if (await blockBetween(s.me, customerId, tx)) return "blocked";
    // Only while it's still open, unexpired, and still waiting on me
    const moved = await setStatus(
      tx,
      id,
      ["requested"],
      "accepted",
      at,
      {
        makerUserId: s.me,
        acceptedAt: at,
        readyOn,
        quoteTotalCents: quote.totalCents,
        quoteNote: note || null,
        collectionCode: String(1000 + Math.floor(Math.random() * 9000)),
      },
      and(
        eq(orderTable.round, row.round),
        gt(orderTable.expiresAt, at),
        sql`exists (select 1 from ${orderCandidates} where ${orderCandidates.orderId} = ${id} and ${orderCandidates.round} = ${row.round} and ${orderCandidates.makerUserId} = ${s.me} and ${orderCandidates.state} = 'waiting')`,
      ),
    );
    if (!moved) return false;
    // Only owners still waiting are cleared; a decline stays a decline
    await tx
      .update(orderCandidates)
      .set({ state: "accepted" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.makerUserId, s.me),
        ),
      );
    await tx
      .update(orderCandidates)
      .set({ state: "cleared" })
      .where(
        and(
          eq(orderCandidates.orderId, id),
          eq(orderCandidates.round, row.round),
          eq(orderCandidates.state, "waiting"),
        ),
      );
    await tx
      .insert(orderChats)
      .values({ orderId: id, makerUserId: s.me, makerLastReadAt: at });
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: s.me,
      text: `Order ${id} accepted · ${plural(t.models, "model")}, ${plural(t.pieces, "piece")} · ${dayLabel(at)}`,
      createdAt: at,
    });
    if (settings?.firstMessage)
      await tx.insert(orderChatMessages).values({
        orderId: id,
        makerUserId: s.me,
        authorUserId: s.me,
        text: settings.firstMessage,
        // After Tinkroo's message above: the chat is in time order
        createdAt: new Date(at.getTime() + 1),
      });
    return true;
  });
  if (won === "blocked")
    return fail("invalid_state", "This request is no longer open.");
  if (won) {
    const payBy = new Date(at.getTime() + PAY_WITHIN_MS);
    const remindAt = new Date(payBy.getTime() - PAY_REMINDER_MS);
    after(() =>
      start(paymentDeadline, [
        { orderId: id, acceptedAt: at, remindAt, payBy },
      ]).catch((error) =>
        console.error("[orders] couldn't start the payment timer", error),
      ),
    );
    notify([row.customerId], {
      kind: "accepted",
      title: `${maker(s, s.me, 0).displayName} accepted your order · ${row.title}`,
      body: `The total price is ${formatSgd(quote.totalCents)}. Pay for the order. Then the Maker can start the print.`,
      url: `/orders/${id}`,
    });
    return { ok: true, data: { id } };
  }
  // Someone got there first: say what happened
  const [now] = await postgres
    .select({ status: orderTable.status, expiresAt: orderTable.expiresAt })
    .from(orderTable)
    .where(eq(orderTable.id, id));
  if (now?.status === "cancelled")
    return fail("cancelled", "The customer cancelled this order.");
  if (
    now?.status === "expired" ||
    (now?.expiresAt && now.expiresAt <= new Date())
  )
    return fail("expired", "This request expired before anyone accepted it.");
  return fail("taken", "Another owner accepted this first.");
}

/** Sets my answer to an open request in its current round. */
async function setMyCandidate(
  s: Snapshot,
  row: OrderRow,
  from: "waiting" | "declined",
  set: Partial<typeof orderCandidates.$inferInsert>,
) {
  const changed = await postgres
    .update(orderCandidates)
    .set(set)
    .where(
      and(
        eq(orderCandidates.orderId, row.id),
        eq(orderCandidates.round, row.round),
        eq(orderCandidates.makerUserId, s.me),
        eq(orderCandidates.state, from),
      ),
    )
    .returning({ orderId: orderCandidates.orderId });
  return changed.length > 0;
}

export async function declineRequest(
  id: string,
  reason?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  if (requestState(s, row) !== "open")
    return fail("invalid_state", "This request is no longer open.");
  const declined = await setMyCandidate(s, row, "waiting", {
    state: "declined",
    note: reason?.trim() || null,
  });
  return declined
    ? ok
    : fail("invalid_state", "This request is no longer open.");
}

/** Undo a decline while the request is still open. */
export async function undoDeclineRequest(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  if (requestState(s, row) !== "declined")
    return fail("invalid_state", "This request is no longer open.");
  const undone = await setMyCandidate(s, row, "declined", {
    state: "waiting",
    note: null,
  });
  return undone ? ok : fail("invalid_state", "This request is no longer open.");
}

/** Hide a request another owner accepted first (or the customer cancelled). */
export async function dismissRequest(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = requestRows(s).find((o) => o.id === id);
  if (!row || !myCandidate(s, row))
    return fail("not_found", "Request not found.");
  await postgres
    .update(orderCandidates)
    .set({ dismissedAt: new Date() })
    .where(
      and(
        eq(orderCandidates.orderId, id),
        eq(orderCandidates.round, row.round),
        eq(orderCandidates.makerUserId, s.me),
      ),
    );
  return ok;
}

// owner: jobs

const myJobRow = (s: Snapshot, id: string) =>
  s.orders.find((o) => o.id === id && o.ownerId === s.me);

/** Still this owner's job. */
const stillMine = (s: Snapshot) => eq(orderTable.makerUserId, s.me);

export async function startPrinting(id: string): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "accepted")
    return fail("invalid_state", "This job isn't waiting to print.");
  if (!row.payment)
    return fail("invalid_state", "The customer hasn't paid yet.");
  const at = new Date();
  const started = await postgres.transaction(async (tx) => {
    const moved = await setStatus(
      tx,
      id,
      ["accepted"],
      "printing",
      at,
      { printingAt: at },
      stillMine(s),
    );
    if (moved)
      await postSystem(
        tx,
        s,
        id,
        s.me,
        `Order ${id} printing · ${dayLabel(at)}`,
        at,
      );
    return moved;
  });
  return started
    ? ok
    : fail("invalid_state", "This job isn't waiting to print.");
}

/** Tick a model off as printed (or untick it). */
export async function setLinePrinted(
  id: string,
  lineId: string,
  printed: boolean,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "accepted" && row.status !== "printing")
    return fail("invalid_state", "This job is past printing.");
  if (!row.lines.some((l) => l.id === lineId))
    return fail("invalid_input", "That model isn't in this order.");
  const at = new Date();
  const saved = await postgres.transaction(async (tx) => {
    // Recheck under the lock: a release or Ready may have landed meanwhile
    const current = await lockOrder(tx, id);
    if (
      current?.makerUserId !== s.me ||
      (current.status !== "accepted" && current.status !== "printing")
    )
      return false;
    await tx
      .update(orderLines)
      .set({ printedAt: printed ? at : null })
      .where(and(eq(orderLines.id, lineId), eq(orderLines.orderId, id)));
    await tx
      .update(orderTable)
      .set({ updatedAt: at })
      .where(eq(orderTable.id, id));
    return true;
  });
  return saved ? ok : fail("invalid_state", "This job is past printing.");
}

export async function markReady(
  id: string,
  window: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "printing")
    return fail("invalid_state", "Start printing before marking it ready.");
  if (!row.lines.every((l) => row.printedLineIds.includes(l.id)))
    return fail(
      "invalid_state",
      `Tick all ${plural(row.lines.length, "model")} as printed first.`,
    );
  const pickupWindow = window.trim();
  if (!pickupWindow) return fail("invalid_input", "Choose a pickup window.");
  const at = new Date();
  const ready = await postgres.transaction(async (tx) => {
    // Recheck under the lock, so an untick that landed meanwhile counts
    await lockOrder(tx, id);
    const [unprinted] = await tx
      .select({ id: orderLines.id })
      .from(orderLines)
      .where(and(eq(orderLines.orderId, id), isNull(orderLines.printedAt)))
      .limit(1);
    if (unprinted) return "unprinted" as const;
    const moved = await setStatus(
      tx,
      id,
      ["printing"],
      "ready",
      at,
      { pickupWindow, readyAt: at },
      stillMine(s),
    );
    if (moved)
      await postSystem(
        tx,
        s,
        id,
        s.me,
        `Order ${id} ready to collect · ${pickupWindow}`,
        at,
      );
    return moved;
  });
  if (ready === "unprinted")
    return fail(
      "invalid_state",
      `Tick all ${plural(row.lines.length, "model")} as printed first.`,
    );
  if (!ready)
    return fail("invalid_state", "Start printing before marking it ready.");
  notify([row.customerId], {
    kind: "ready",
    title: `Your print is completed · ${row.title}`,
    body: `Pickup area: ${ownerSummary(s, s.me).area}. Pickup time: ${pickupWindow}.`,
    url: `/orders/${id}`,
  });
  return ok;
}

/** Longest pickup window text. */
const WINDOW_MAX = 100;

/** Change the pickup time of a ready order, before handover. Tells the customer in chat. */
export async function changePickupWindow(
  id: string,
  window: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  const notWaiting = fail(
    "invalid_state",
    "You can change the pickup time only while the order is waiting to be collected.",
  );
  if (row.status !== "ready" || row.handedOverAt) return notWaiting;
  const next = window.trim();
  if (!next) return fail("invalid_input", "Choose a pickup window.");
  if (next.length > WINDOW_MAX)
    return fail(
      "invalid_input",
      `Keep the pickup time under ${WINDOW_MAX} characters.`,
    );
  if (next === row.pickupWindow)
    return fail("invalid_input", "That's already the pickup time.");
  const result = await postgres.transaction(async (tx) => {
    const changed = await tx
      .update(orderTable)
      .set({ pickupWindow: next })
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "ready"),
          isNull(orderTable.handedOverAt),
          stillMine(s),
        ),
      )
      .returning({ id: orderTable.id });
    if (changed.length === 0) return notWaiting;
    await postSystem(tx, s, id, s.me, `Pickup time changed · ${next}`);
    return ok;
  });
  if (result.ok)
    notify([row.customerId], {
      kind: "ready",
      title: `New pickup time · ${row.title}`,
      body: `Pickup area: ${ownerSummary(s, s.me).area}. Pickup time: ${next}.`,
      url: `/orders/${id}`,
    });
  return result;
}

/** The owner types the customer's 4-digit code; the server compares it. */
export async function confirmHandover(
  id: string,
  code: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  if (row.status !== "ready" || row.handedOverAt)
    return fail("invalid_state", "This job isn't waiting for handover.");
  if (!/^\d{4}$/.test(code.trim()))
    return fail("invalid_input", "Enter the 4-digit code.");
  if (code.trim() !== row.collectionCode)
    return fail(
      "wrong_code",
      `That code doesn't match. Ask ${userRow(s, row.customerId).firstName} to check their order page.`,
    );
  const at = new Date();
  return postgres.transaction(async (tx) => {
    const handed = await tx
      .update(orderTable)
      .set({ handedOverAt: at, updatedAt: at })
      .where(
        and(
          eq(orderTable.id, id),
          eq(orderTable.status, "ready"),
          isNull(orderTable.handedOverAt),
          stillMine(s),
        ),
      )
      .returning({ id: orderTable.id });
    if (handed.length === 0)
      return fail("invalid_state", "This job isn't waiting for handover.");
    await postSystem(
      tx,
      s,
      id,
      s.me,
      `Order ${id} handed over · ${timeLabel(at)}`,
      at,
    );
    return ok;
  });
}

/** Give the whole order back to the customer, with a reason. */
export async function releaseJob(
  id: string,
  reason: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = myJobRow(s, id);
  if (!row) return fail("not_found", "Job not found.");
  const notReleasable = fail(
    "invalid_state",
    "Only jobs you haven't finished can be released.",
  );
  if (row.status !== "accepted" && row.status !== "printing")
    return notReleasable;
  if (!reason.trim())
    return fail("invalid_input", "Tell the customer why you're releasing it.");
  const at = new Date();
  const result = await postgres.transaction(async (tx) => {
    const current = await lockOrder(tx, id);
    const moved = await setStatus(
      tx,
      id,
      ["accepted", "printing"],
      "released",
      at,
      {
        makerUserId: null,
        readyOn: null,
        quoteTotalCents: null,
        quoteNote: null,
        collectionCode: null,
        // The next owner starts their own steps
        acceptedAt: null,
        printingAt: null,
        readyAt: null,
        pickupWindow: null,
      },
      stillMine(s),
    );
    if (!moved) return notReleasable;
    await tx.insert(orderReleases).values({
      orderId: id,
      makerUserId: s.me,
      reason: reason.trim(),
      at,
      acceptedAt: current.acceptedAt,
      printingAt: current.printingAt,
    });
    await tx
      .update(orderLines)
      .set({ printedAt: null })
      .where(eq(orderLines.orderId, id));
    // Refunded in full
    await refundDue(tx, id);
    await closeChat(tx, id, s.me, at);
    await postSystem(
      tx,
      s,
      id,
      s.me,
      `You released the order · ${dayLabel(at)} ${timeLabel(at)}`,
      at,
    );
    return ok;
  });
  if (result.ok) {
    await settlePayments(id);
    notify([row.customerId], {
      kind: "requestEnded",
      title: `${maker(s, s.me, 0).displayName} cannot complete your order · ${row.title}`,
      body: "You can select a different Maker.",
      url: `/orders/${id}`,
    });
  }
  return result;
}

export async function sendChatMessage(
  id: string,
  text: string,
  photo?: string,
): Promise<ActionResult> {
  const s = await loadSnapshot(id);
  const row = jobRows(s).find((o) => o.id === id);
  if (!row) return fail("not_found", "Job not found.");
  const chat = chatRow(s, id);
  const { state } = chatInfo(s, row, chat);
  if (!chat || state === "read_only" || state === "deleted")
    return fail("read_only", "Messages are closed for this order.");
  if (!text.trim() && !photo)
    return fail("invalid_input", "Write a message or add a photo.");
  const badPhoto = photo && photoError(photo);
  if (badPhoto) return fail("invalid_input", badPhoto);
  const blocked = await blockBetween(s.me, row.customerId);
  if (blocked)
    return fail(
      "read_only",
      blocked === "mine"
        ? "You blocked this person. Unblock them to send a message."
        : "Messages are closed for this order.",
    );
  const photoKey = photo ? await storeChatPhoto(id, s.me, photo) : null;
  const at = new Date();
  await postgres.transaction(async (tx) => {
    await tx.insert(orderChatMessages).values({
      orderId: id,
      makerUserId: s.me,
      authorUserId: s.me,
      text: text.trim() || null,
      photoKey,
      createdAt: at,
    });
    await tx
      .update(orderChats)
      .set({ makerLastReadAt: at })
      .where(and(eq(orderChats.orderId, id), eq(orderChats.makerUserId, s.me)));
  });
  notify([row.customerId], {
    kind: "makerMessage",
    title: `${maker(s, s.me, 0).displayName} · ${row.title}`,
    body: text.trim() || "This message has a photo.",
    url: `/orders/chat/${id}`,
  });
  return ok;
}

// owner: profile and onboarding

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

/** App schemes Stripe may send a Maker back to (one per build), as in auth.ts. */
const APP_SCHEMES = ["tinkroo:", "tinkroo-preview:", "tinkroo-dev:", "exp:"];

/**
 * This site's public address, for links Stripe sends people back to. Read from
 * the forwarded headers: behind a proxy (Vercel, portless) request.nextUrl
 * carries the server's own localhost address, not the public one.
 */
async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/** An app address Stripe may return to, or null if it isn't one of ours. */
export function appReturnUrl(url: string | null | undefined) {
  if (!url) return null;
  try {
    return APP_SCHEMES.includes(new URL(url).protocol) ? url : null;
  } catch {
    return null;
  }
}

/**
 * A link to Stripe's hosted pages: `setup` to set up payouts or give Stripe
 * details it needs, `dashboard` to see payouts and bank details. From the
 * app, pass the app address to come back to; on the web, the Maker comes
 * back to setup (or Profile, or Settings).
 */
export async function payoutsLink(
  kind: "setup" | "dashboard",
  options: { app?: string; from?: "profile" | "settings" } = {},
): Promise<ActionResult<{ url: string }>> {
  const user = await signedInUser();
  const origin = await siteOrigin();
  const app = appReturnUrl(options.app);
  if (options.app && !app)
    return fail("invalid_input", "That return address isn't allowed.");
  const back = new URL(
    serializePayoutsBack(
      "/api/payouts/back",
      app ? { to: app } : { from: options.from },
    ),
    origin,
  );
  // An expired web link makes a fresh one; the app asks again itself
  const refresh = app
    ? back
    : new URL(
        serializePayoutsStart("/api/payouts/start", {
          kind,
          from: options.from,
        }),
        origin,
      );
  try {
    const url = await createPayoutsLink(user, kind, {
      refreshUrl: refresh.toString(),
      returnUrl: back.toString(),
    });
    return { ok: true, data: { url } };
  } catch (error) {
    if (error instanceof PayoutsError)
      return fail("invalid_state", error.message);
    console.error("[payouts] couldn't make a Stripe link", error);
    return fail(
      "unavailable",
      "We couldn't reach our payments partner. Try again in a minute.",
    );
  }
}

/**
 * Reads the Maker's payout status from Stripe now, after they leave the
 * onboarding form. Webhooks keep it current otherwise.
 */
export async function refreshPayouts(): Promise<ActionResult> {
  const user = await signedInUser();
  const maker = await loadMaker(user.id);
  if (!maker?.stripeAccountId) return ok;
  try {
    await syncPayouts(maker.stripeAccountId);
  } catch (error) {
    console.error("[payouts] couldn't refresh status", error);
  }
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
/** Largest printer or chat photo, after the app or browser shrinks it. */
const PHOTO_MAX_BYTES = 400 * 1024;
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

/** Why a photo (an image data URL) can't be saved, if it can't. */
function photoError(photo: string) {
  const match =
    /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
  if (!match) return "Add photos as JPEG, PNG or WebP files.";
  const base64 = match[1];
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  if ((base64.length * 3) / 4 - padding > PHOTO_MAX_BYTES)
    return "Each photo must be 400 KB or smaller. Try a smaller photo.";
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
  const ids = colourIds.filter((id) => COLOURS[id]);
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
