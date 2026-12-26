import "server-only";
import { db as postgres } from "@web/db";
import { users } from "@web/db/schema/auth";
import { customerProfiles } from "@web/db/schema/customers";
import { eq, inArray } from "drizzle-orm";
import { COLOURS } from "../catalogue";
import { MODEL_NAME_MAX } from "../limits";
import { type MakerRecord, toOwners } from "../maker/record";
import { areaFor } from "../postal";
import { signedInUser } from "../session";
import { iso } from "../time";
import type {
  JobStatus,
  LineCheck,
  Maker,
  NewRequestLine,
  OrderLine,
  OrderTotals,
  OwnerSummary,
  ReleaseCause,
  Request,
} from "../types";
import type {
  ChatRow,
  LineRow,
  OrderRow,
  OwnerRow,
  PrinterRow,
  UserRow,
} from "./row-types";

/** Saved as the release's reason when the time to pay ran out. */
export const UNPAID = "Not paid in 24 hours";

/**
 * What one request needs about the signed-in person's orders, in the row
 * shapes the views below use. Loaded per call, never shared between requests.
 */
export type Snapshot = {
  /** The signed-in account. */
  me: string;
  users: UserRow[];
  owners: OwnerRow[];
  orders: OrderRow[];
  chats: ChatRow[];
  /** How many orders each customer here has placed, for the Maker's view. */
  orderCounts: Record<string, number>;
};

export const emptySnapshot = (me: string): Snapshot => ({
  me,
  users: [],
  owners: [],
  orders: [],
  chats: [],
  orderCounts: {},
});

/** The account and nothing loaded yet. */
export const baseSnapshot = async () =>
  emptySnapshot((await signedInUser()).id);

/** Orders this account placed, was asked to print, accepted or released. */
export function loadOrders(me: string, id?: string) {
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

export function orderRow(o: LoadedOrder): OrderRow {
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

export function chatRows(o: LoadedOrder): ChatRow[] {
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
export async function loadPeople(ids: string[]): Promise<UserRow[]> {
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

/** Adds Makers (and their accounts) the snapshot doesn't have yet. */
export async function withMakers(s: Snapshot, records: MakerRecord[]) {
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

export function userRow(s: Snapshot, userId: string): UserRow {
  const u = s.users.find((x) => x.id === userId);
  if (!u) throw new Error(`Unknown user ${userId}`);
  return u;
}

/** First name + initial, e.g. "Ru Chern C." */
export const displayName = (u: UserRow) =>
  u.lastInitial ? `${u.firstName} ${u.lastInitial}.` : u.firstName;

export function ownerRow(s: Snapshot, userId: string): OwnerRow {
  const o = s.owners.find((x) => x.userId === userId);
  if (!o) throw new Error(`Unknown owner ${userId}`);
  return o;
}

/** "Bambu Lab P1S" */
export const printerName = (p: Pick<PrinterRow, "brand" | "model">) =>
  p.brand === "Other" ? p.model : `${p.brand} ${p.model}`;

export function ownerSummary(s: Snapshot, userId: string): OwnerSummary {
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
export function maker(s: Snapshot, userId: string, distanceKm: number): Maker {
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

export function toLine(row: LineRow): OrderLine {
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

export function totals(lines: LineRow[]): OrderTotals {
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
export function lineCheck(line: LineRow, owner: OwnerRow): LineCheck {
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

/** A message from someone other than the signed-in person or Tinkroo. */
export const isFromOther = (s: Snapshot, authorId: string) =>
  authorId !== "system" && authorId !== s.me;

export const byUpdated = (a: { updatedAt: string }, b: { updatedAt: string }) =>
  b.updatedAt.localeCompare(a.updatedAt);

export const myCandidate = (s: Snapshot, row: OrderRow) =>
  row.candidates.find((c) => c.ownerId === s.me);

/** Rows that went to this owner as a request. Never the owner's own orders. */
export function requestRows(s: Snapshot) {
  return s.orders.filter((o) => o.customerId !== s.me && myCandidate(s, o));
}

export function requestState(s: Snapshot, row: OrderRow): Request["state"] {
  const c = myCandidate(s, row);
  if (!c) return "expired";
  if (c.state === "accepted") return "accepted";
  if (c.state === "expired" || row.status === "expired") return "expired";
  if (c.state === "cleared" || row.status !== "requested") return "cleared";
  if (c.state === "declined") return "declined";
  return "open";
}

/** Rows this owner accepted, including ones they released or the customer cancelled. */
export function jobRows(s: Snapshot) {
  return s.orders.filter(
    (o) => o.ownerId === s.me || o.releases.some((r) => r.ownerId === s.me),
  );
}

export function jobStatus(s: Snapshot, row: OrderRow): JobStatus {
  if (row.releases.some((r) => r.ownerId === s.me)) return "released";
  return row.status as JobStatus;
}

export const myOrderRow = (s: Snapshot, id: string) =>
  s.orders.find((o) => o.id === id && o.customerId === s.me);

export function toLineRow(line: NewRequestLine, index: number): LineRow {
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
export const alreadyAsked = (row: OrderRow) => [
  ...new Set([
    ...row.askedBefore,
    ...row.candidates.map((c) => c.ownerId),
    ...row.releases.map((r) => r.ownerId),
  ]),
];

export const myJobRow = (s: Snapshot, id: string) =>
  s.orders.find((o) => o.id === id && o.ownerId === s.me);
