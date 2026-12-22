import "server-only";
import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import { orderCandidates, orderReleases, orders } from "@web/db/schema/orders";
import { blockedUsers, userSettings } from "@web/db/schema/settings";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getAreaForPostalCode } from "..";
import { COLOURS } from "../mock-store";
import { fail, ok } from "../result";
import { signedInUser } from "../session";
import type { ActionResult } from "../types";

/** "Ru Chern C.", as the other person on an order sees it. */
function shortName(name: string) {
  const words = name.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : undefined;
  return last
    ? `${words.join(" ")} ${last[0].toUpperCase()}.`
    : (words[0] ?? "");
}

/** Whether usage analytics may run for this account. On unless switched off. */
export async function getShareUsage() {
  const { id } = await signedInUser();
  const [row] = await db
    .select({ shareUsage: userSettings.shareUsage })
    .from(userSettings)
    .where(eq(userSettings.userId, id));
  return row?.shareUsage ?? true;
}

export async function setShareUsage(on: boolean): Promise<ActionResult> {
  const { id } = await signedInUser();
  if (typeof on !== "boolean")
    return fail("invalid_input", "Choose on or off.");
  await db
    .insert(userSettings)
    .values({ userId: id, shareUsage: on })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { shareUsage: on, updatedAt: new Date() },
    });
  return ok;
}

/** What Makers and customers see of this account. */
export async function getWhatOthersSee() {
  const { id } = await signedInUser();
  const [user, customer, maker] = await Promise.all([
    db.query.users.findFirst({ where: { id }, columns: { name: true } }),
    db.query.customerProfiles.findFirst({
      where: { userId: id },
      columns: { postalCode: true },
    }),
    db.query.makerProfiles.findFirst({
      where: { userId: id },
      columns: { displayName: true, area: true },
    }),
  ]);
  return {
    name: shortName(user?.name ?? ""),
    /** Unset until they've saved a postal code. */
    area: customer?.postalCode
      ? ((await getAreaForPostalCode(customer.postalCode)) ?? undefined)
      : undefined,
    /** Unset until they've set up as a Maker. */
    maker: maker?.displayName
      ? { displayName: maker.displayName, area: maker.area ?? undefined }
      : undefined,
  };
}

/** People this account blocked, newest first. */
export async function listBlockedPeople() {
  const { id } = await signedInUser();
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      blockedAt: blockedUsers.createdAt,
    })
    .from(blockedUsers)
    .innerJoin(users, eq(users.id, blockedUsers.blockedUserId))
    .where(eq(blockedUsers.userId, id))
    .orderBy(desc(blockedUsers.createdAt));
  return rows.map((row) => ({
    id: row.id,
    name: shortName(row.name),
    blockedAt: row.blockedAt.toISOString(),
  }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Held until the transaction ends, so blocking someone and accepting their
 * order can't both go through at once.
 */
export async function lockPair(tx: Tx, a: string, b: string) {
  const pair = [a, b].sort().join(":");
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${pair}, 0))`,
  );
}

/** "mine" when `me` blocked `other`, "theirs" when only `other` did. */
export async function blockBetween(
  me: string,
  other: string,
  from: Tx | typeof db = db,
) {
  const rows = await from
    .select({ by: blockedUsers.userId })
    .from(blockedUsers)
    .where(
      or(
        and(eq(blockedUsers.userId, me), eq(blockedUsers.blockedUserId, other)),
        and(eq(blockedUsers.userId, other), eq(blockedUsers.blockedUserId, me)),
      ),
    );
  if (rows.some((row) => row.by === me)) return "mine";
  return rows.length ? "theirs" : null;
}

/** The person on the other side of an order's chat, or null if not theirs. */
async function otherOnOrder(me: string, orderId: string) {
  const [[order], releases] = await Promise.all([
    db
      .select({ customer: orders.customerUserId, maker: orders.makerUserId })
      .from(orders)
      .where(eq(orders.id, orderId)),
    db
      .select({ maker: orderReleases.makerUserId })
      .from(orderReleases)
      .where(eq(orderReleases.orderId, orderId))
      .orderBy(desc(orderReleases.at)),
  ]);
  if (!order) return null;
  // The customer's chat is with their Maker, or the last one who released it
  if (order.customer === me) return order.maker ?? releases[0]?.maker ?? null;
  return order.maker === me || releases.some((r) => r.maker === me)
    ? order.customer
    : null;
}

/** The other person on an order, and whether this account blocked them. */
export async function getOrderBlock(orderId: string) {
  const { id: me } = await signedInUser();
  const userId = await otherOnOrder(me, orderId);
  if (!userId) return null;
  return { userId, isBlocked: (await blockBetween(me, userId)) === "mine" };
}

/** Blocks the other person on an order they shared. */
export async function blockUser(orderId: string): Promise<ActionResult> {
  const { id: me } = await signedInUser();
  const other = await otherOnOrder(me, orderId);
  if (!other) return fail("not_found", "Order not found.");
  const active = await db.transaction(async (tx) => {
    await lockPair(tx, me, other);
    const [active] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(
        and(
          inArray(orders.status, ["accepted", "printing", "ready"]),
          or(
            and(eq(orders.customerUserId, me), eq(orders.makerUserId, other)),
            and(eq(orders.customerUserId, other), eq(orders.makerUserId, me)),
          ),
        ),
      )
      .limit(1);
    if (active) return active;
    await tx
      .insert(blockedUsers)
      .values({ userId: me, blockedUserId: other })
      .onConflictDoNothing();
    // Requests waiting between the two count as declined
    for (const [customer, maker] of [
      [me, other],
      [other, me],
    ])
      await tx
        .update(orderCandidates)
        .set({ state: "declined" })
        .where(
          and(
            eq(orderCandidates.makerUserId, maker),
            eq(orderCandidates.state, "waiting"),
            inArray(
              orderCandidates.orderId,
              tx
                .select({ id: orders.id })
                .from(orders)
                .where(eq(orders.customerUserId, customer)),
            ),
          ),
        );
  });
  if (active)
    return fail(
      "invalid_state",
      `You still have order ${active.id} together, and you both need the chat to finish it. You can block them once it's collected or cancelled.`,
    );
  return ok;
}

export async function unblockUser(userId: string): Promise<ActionResult> {
  const { id: me } = await signedInUser();
  await db
    .delete(blockedUsers)
    .where(
      and(eq(blockedUsers.userId, me), eq(blockedUsers.blockedUserId, userId)),
    );
  return ok;
}

const CHAT_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What the signed-in person gave us or did here, for "Download your data".
 * Each field is listed by hand, so storage keys, Stripe ids, collection codes
 * and other people's details stay out when a table gains a column.
 */
export async function exportMyData() {
  const { id: me } = await signedInUser();
  const [
    user,
    customer,
    saved,
    cart,
    [choices],
    blocked,
    maker,
    placed,
    jobs,
    chats,
  ] = await Promise.all([
    db.query.users.findFirst({ where: { id: me } }),
    db.query.customerProfiles.findFirst({ where: { userId: me } }),
    db.query.customerSavedModels.findMany({ where: { userId: me } }),
    db.query.customerCartLines.findMany({ where: { userId: me } }),
    db.select().from(userSettings).where(eq(userSettings.userId, me)),
    listBlockedPeople(),
    db.query.makerProfiles.findFirst({
      where: { userId: me },
      with: { printers: true, stock: true },
    }),
    db.query.orders.findMany({
      where: { customerUserId: me },
      orderBy: { createdAt: "asc" },
      with: {
        lines: { orderBy: { position: "asc" }, with: { files: true } },
        payments: true,
      },
    }),
    db.query.orders.findMany({
      where: { makerUserId: me },
      orderBy: { createdAt: "asc" },
      with: {
        lines: { orderBy: { position: "asc" } },
        payments: { where: { makerUserId: me } },
      },
    }),
    db.query.orderChats.findMany({
      where: { OR: [{ makerUserId: me }, { order: { customerUserId: me } }] },
      with: {
        order: true,
        messages: { orderBy: { createdAt: "asc" } },
      },
    }),
  ]);
  if (!user) throw new Error("Account not found");

  const authorIds = [
    ...new Set(
      chats.flatMap((c) => c.messages.flatMap((m) => m.authorUserId ?? [])),
    ),
  ];
  const authors = authorIds.length
    ? await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, authorIds))
    : [];
  const authorName = (id: string | null) => {
    if (id === me) return "You";
    const author = authors.find((a) => a.id === id);
    return author ? shortName(author.name) : "Tinkroo";
  };
  const colour = (id: string) => COLOURS[id]?.name ?? id;

  /** Chats past their 7 days are gone from the app, so from here too. */
  const isKept = ({ order, ...chat }: (typeof chats)[number]) => {
    if (chat.deletedAt) return false;
    if (chat.disputeOpen) return true;
    const ended =
      chat.closedAt ??
      (order?.status === "released" || order?.status === "cancelled"
        ? order.updatedAt
        : order?.handedOverAt && order.collectedAt
          ? new Date(Math.max(+order.handedOverAt, +order.collectedAt))
          : null);
    return !ended || +ended + CHAT_KEEP_MS > Date.now();
  };

  return {
    exportedAt: new Date(),
    about: "Money is in Singapore cents: 1250 means S$ 12.50.",
    profile: {
      name: user.name,
      email: user.email,
      photo: user.image,
      joinedAt: user.createdAt,
      postalCode: customer?.postalCode ?? null,
    },
    savedModels: saved.map((m) => ({
      name: m.name,
      from: m.source,
      link: m.url,
      savedAt: m.savedAt,
    })),
    cart: cart.map((l) => ({
      name: l.name,
      from: l.source,
      link: l.url,
      material: l.material,
      colour: colour(l.colourId),
      quantity: l.quantity,
      note: l.note,
      fileName: l.fileName,
      addedAt: l.addedAt,
    })),
    orders: placed.map((o) => ({
      number: o.id,
      title: o.title,
      status: o.status,
      pickupArea: o.pickupArea,
      models: o.lines.map((l) => ({
        name: l.name,
        link: l.sourceUrl,
        material: l.material,
        colour: colour(l.colourId),
        quantity: l.quantity,
        note: l.note,
        fileNames: l.files.map((f) => f.name),
      })),
      makersPriceCents: o.quoteTotalCents,
      createdAt: o.createdAt,
      acceptedAt: o.acceptedAt,
      readyAt: o.readyAt,
      collectedAt: o.collectedAt,
      cancelledAt: o.cancelledAt,
      yourRating:
        o.ratingStars === null
          ? null
          : {
              stars: o.ratingStars,
              tags: o.ratingTags,
              comment: o.ratingComment,
              at: o.ratedAt,
            },
      yourReport: o.reportReason && {
        reason: o.reportReason,
        details: o.reportDetails,
        at: o.reportedAt,
      },
    })),
    payments: placed.flatMap((o) =>
      o.payments.map((p) => ({
        order: o.id,
        amountCents: p.amountCents,
        method: p.method,
        status: p.status,
        paidAt: p.paidAt,
        receiptNumber: p.receiptNumber,
        refundedCents: p.refundedCents,
        refundedAt: p.refundedAt,
      })),
    ),
    chats: chats.filter(isKept).map((c) => ({
      order: c.orderId,
      messages: c.messages.map((m) => ({
        from: authorName(m.authorUserId),
        text: m.text,
        hasPhoto: m.photoKey !== null,
        at: m.createdAt,
      })),
    })),
    settings: {
      helpImproveTinkroo: choices?.shareUsage ?? true,
      alerts: choices?.alerts ?? {},
      quietHours: choices?.quietHours
        ? { from: choices.quietFrom, until: choices.quietUntil }
        : null,
      travelKm: choices?.travelKm ?? null,
      usualMaterial: choices?.usualMaterial ?? null,
      usualColour: choices?.usualColourId
        ? colour(choices.usualColourId)
        : null,
      askOtherMakers: choices?.askOtherMakers ?? false,
      companyName: choices?.companyName ?? null,
      companyUen: choices?.companyUen ?? null,
      blockedPeople: blocked.map(({ name, blockedAt }) => ({
        name,
        blockedAt,
      })),
    },
    maker: maker
      ? {
          profile: {
            displayName: maker.displayName,
            kind: maker.kind,
            uen: maker.uen,
            yearsExperience: maker.yearsExperience,
            hours: maker.hours,
            phone: maker.phone,
            postalCode: maker.postalCode,
            area: maker.area,
            joinedAt: maker.createdAt,
          },
          settings: {
            acceptingJobs: maker.acceptingJobs,
            emailAlerts: maker.emailAlerts,
            breakUntil: maker.breakUntil,
            maxJobs: maker.maxJobs,
            requestMaxKm: maker.requestMaxKm,
            requestMinCents: maker.requestMinCents,
            requestMaxPieces: maker.requestMaxPieces,
            firstMessage: maker.firstMessage,
            usualDays: maker.usualDays,
          },
          prices: maker.prices,
          printers: maker.printers.map((p) => ({
            brand: p.brand,
            model: p.model,
            nickname: p.nickname,
            technology: p.technology,
            buildVolumeMm: [p.buildWidthMm, p.buildDepthMm, p.buildHeightMm],
            addedAt: p.createdAt,
          })),
          filament: maker.stock.map((s) => ({
            material: s.material,
            spools: s.spools,
            colours: s.colourIds.map(colour),
          })),
          jobs: jobs.map((o) => ({
            number: o.id,
            title: o.title,
            status: o.status,
            models: o.lines.map((l) => ({
              name: l.name,
              material: l.material,
              colour: colour(l.colourId),
              quantity: l.quantity,
            })),
            yourPriceCents: o.quoteTotalCents,
            yourNote: o.quoteNote,
            acceptedAt: o.acceptedAt,
            readyAt: o.readyAt,
            handedOverAt: o.handedOverAt,
            payments: o.payments.map((p) => ({
              yourPriceCents: p.quoteCents,
              status: p.status,
              paidAt: p.paidAt,
              refundedAt: p.refundedAt,
            })),
          })),
        }
      : null,
  };
}
