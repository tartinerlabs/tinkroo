import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import {
  makerPrinters,
  makerProfiles,
  makerStock,
} from "@web/db/schema/makers";
import {
  orderCandidates,
  orderChatMessages,
  orderChats,
  orderEvents,
  orderLineFiles,
  orderLines,
  orderPayments,
  orderReleases,
  orders,
} from "@web/db/schema/orders";
import type { OrderStatus } from "@web/lib/data/types";
import { eq, sql } from "drizzle-orm";
import { forgetBackgroundWork } from "./background";
import { alerts } from "./push";
import { getStripe, pay, resetStripe } from "./stripe";

const HOUR_MS = 60 * 60 * 1000;
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

/** Not 4 digits, so that no date, price or id can look like it. */
export const COLLECTION_CODE = "the-collection-code";
export const QUOTE_CENTS = 1800;
const SERVICE_FEE_CENTS = 50;

/** Empties the database, Stripe, the alerts and the background work. */
export async function startAgain() {
  await db.execute(sql`truncate users, stripe_events cascade`);
  resetStripe();
  forgetBackgroundWork();
  alerts.length = 0;
}

let people = 0;

async function addUser(name: string) {
  const id = `${name.toLowerCase()}-${++people}`;
  await db
    .insert(users)
    .values({ id, name: `${name} Tan`, email: `${id}@example.com` });
  return id;
}

export const addCustomer = () => addUser("Casey");

/** A live Maker with a printer, black PLA and payouts set up. */
export async function addMaker() {
  const id = await addUser("Morgan");
  await db.insert(makerProfiles).values({
    userId: id,
    displayName: `Prints by ${id}`,
    kind: "individual",
    yearsExperience: 3,
    postalCode: "560123",
    area: "Ang Mo Kio",
    acceptingJobs: true,
    prices: {
      minOrderCents: 500,
      setupFeeCents: 200,
      perGramCents: { pla: 10 },
      longPrintPerHourCents: 100,
      multiColourPerModelCents: 300,
      urgentPercent: 20,
    },
    stripeAccountId: `acct_${id}`,
    payoutsStatus: "active",
  });
  await db.insert(makerPrinters).values({
    makerUserId: id,
    brand: "Bambu Lab",
    model: "P1S",
    technology: "FDM",
    buildWidthMm: 256,
    buildDepthMm: 256,
    buildHeightMm: 256,
    multiColour: false,
    printerPhotoKey: `makers/${id}/printer.jpg`,
  });
  await db
    .insert(makerStock)
    .values({ makerUserId: id, material: "pla", colourIds: ["black"] });
  return id;
}

/** Every point an order can be at. Paid and handed over have no status of their own. */
export const ORDER_STATES = [
  "requested",
  "expired",
  "released",
  "accepted",
  "paid",
  "printing",
  "ready",
  "handedOver",
  "collected",
  "cancelled",
] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/** What the order went through to get there, oldest first. */
const HISTORY: Record<OrderState, OrderStatus[]> = {
  requested: ["requested"],
  expired: ["requested", "expired"],
  released: ["requested", "accepted", "released"],
  accepted: ["requested", "accepted"],
  paid: ["requested", "accepted"],
  printing: ["requested", "accepted", "printing"],
  ready: ["requested", "accepted", "printing", "ready"],
  handedOver: ["requested", "accepted", "printing", "ready"],
  collected: ["requested", "accepted", "printing", "ready", "collected"],
  cancelled: ["requested", "accepted", "cancelled"],
};

const IS_PAID = new Set<OrderState>([
  "paid",
  "printing",
  "ready",
  "handedOver",
  "collected",
]);

/**
 * An order for one model, sent to these Makers. The first one accepts, in the
 * states after that. `releasedBy` is a Maker who had it before them.
 */
export async function addOrder(
  state: OrderState,
  {
    customerId,
    makerIds,
    releasedBy,
  }: { customerId: string; makerIds: string[]; releasedBy?: string },
) {
  const [makerId] = makerIds;
  const history = HISTORY[state];
  const status = history[history.length - 1];
  /** When it got there, an hour per step. Unset if it never did. */
  const at = (step: OrderStatus) => {
    const index = history.indexOf(step);
    return index < 0 ? undefined : hoursFromNow(index - history.length);
  };
  const wasAccepted = history.includes("accepted");
  const hasMaker = wasAccepted && status !== "released";
  const isHandedOver = state === "handedOver" || state === "collected";
  const round = releasedBy ? 2 : 1;

  const [{ id }] = await db
    .insert(orders)
    .values({
      customerUserId: customerId,
      title: "Desk hook",
      pickupArea: "Bishan",
      status,
      round,
      sentAt: at("requested"),
      expiresAt: hoursFromNow(status === "expired" ? -1 : 12),
      cancelledAt: at("cancelled"),
      ...(hasMaker && {
        makerUserId: makerId,
        acceptedAt: at("accepted"),
        readyOn: "2030-01-02",
        quoteTotalCents: QUOTE_CENTS,
        collectionCode: COLLECTION_CODE,
        printingAt: at("printing"),
        readyAt: at("ready"),
        pickupWindow: at("ready") && "Sat 2 Jan, 6–9 pm",
        handedOverAt: isHandedOver ? hoursFromNow(-1) : undefined,
        collectedAt: at("collected"),
      }),
    })
    .returning({ id: orders.id });

  const [line] = await db
    .insert(orderLines)
    .values({
      orderId: id,
      position: 0,
      name: "Desk hook",
      material: "pla",
      colourId: "black",
      quantity: 2,
      sizeMm: [40, 30, 20],
      gramsEach: 12,
      minutesEach: 45,
      printedAt: at("ready"),
    })
    .returning({ id: orderLines.id });
  await db.insert(orderLineFiles).values({
    lineId: line.id,
    name: "hook.stl",
    sizeBytes: 1024,
    storageKey: `customers/${customerId}/hook.stl`,
  });

  if (releasedBy) {
    await db.insert(orderCandidates).values({
      orderId: id,
      round: 1,
      makerUserId: releasedBy,
      state: "accepted",
      distanceKm: 1,
    });
    await addRelease(id, releasedBy);
  }
  const candidateState = (isFirst: boolean) => {
    if (status === "requested") return "waiting" as const;
    if (status === "expired") return "expired" as const;
    return isFirst ? ("accepted" as const) : ("cleared" as const);
  };
  await db.insert(orderCandidates).values(
    makerIds.map((makerUserId, index) => ({
      orderId: id,
      round,
      makerUserId,
      state: candidateState(index === 0),
      distanceKm: index + 1,
    })),
  );
  await db.insert(orderEvents).values(
    history.map((step) => ({
      orderId: id,
      status: step,
      at: at(step) as Date,
    })),
  );
  if (status === "released") await addRelease(id, makerId);
  else if (wasAccepted)
    await addChat(id, makerId, status === "cancelled" ? new Date() : null);
  if (IS_PAID.has(state)) {
    const { intentId } = await addPayment(id);
    pay(intentId);
    await db
      .update(orderPayments)
      .set({ status: "succeeded", paidAt: at("accepted"), method: "card" })
      .where(eq(orderPayments.orderId, id));
  }
  return id;
}

async function addRelease(orderId: string, makerUserId: string) {
  await db.insert(orderReleases).values({
    orderId,
    makerUserId,
    reason: "My printer broke",
    at: hoursFromNow(-9),
    acceptedAt: hoursFromNow(-10),
  });
  await addChat(orderId, makerUserId, hoursFromNow(-9));
}

async function addChat(
  orderId: string,
  makerUserId: string,
  closedAt: Date | null,
) {
  await db.insert(orderChats).values({ orderId, makerUserId, closedAt });
  await db
    .insert(orderChatMessages)
    .values({ orderId, makerUserId, text: `Order ${orderId} accepted` });
}

/** A payment form open for an accepted order, not paid yet. */
export async function addPayment(orderId: string) {
  const order = await getOrder(orderId);
  const makerUserId = order.makerUserId as string;
  const amountCents = QUOTE_CENTS + SERVICE_FEE_CENTS;
  const intent = await getStripe().paymentIntents.create({
    amount: amountCents,
    currency: "sgd",
  });
  await db.insert(orderPayments).values({
    orderId,
    makerUserId,
    stripeAccountId: `acct_${makerUserId}`,
    stripePaymentIntentId: intent.id,
    amountCents,
    serviceFeeCents: SERVICE_FEE_CENTS,
    quoteCents: QUOTE_CENTS,
  });
  return { intentId: intent.id };
}

export async function getOrder(id: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  return order;
}

export const getPayments = (orderId: string) =>
  db.select().from(orderPayments).where(eq(orderPayments.orderId, orderId));

/** How often the order reached this status. */
export const timesReached = (orderId: string, status: OrderStatus) =>
  db.$count(
    orderEvents,
    sql`${orderEvents.orderId} = ${orderId} and ${orderEvents.status} = ${status}`,
  );
