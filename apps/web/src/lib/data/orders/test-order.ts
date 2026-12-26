import { db } from "@web/db";
import { users } from "@web/db/schema/auth";
import {
  makerPrinters,
  makerProfiles,
  makerStock,
} from "@web/db/schema/makers";
import {
  orderCandidates,
  orderChats,
  orderLines,
  orderPayments,
  orders,
} from "@web/db/schema/orders";
import { DAY_MS } from "../time";

/** For database tests: a customer, two Makers who can print, and one order. */
export const CUSTOMER = "customer";
export const MAKER = "maker";
export const OTHER_MAKER = "other_maker";

export async function addPeople() {
  await db.insert(users).values([
    { id: CUSTOMER, name: "Mei Lin", email: "mei@example.com" },
    { id: MAKER, name: "Jun Hao", email: "jun@example.com" },
    { id: OTHER_MAKER, name: "Siti Aminah", email: "siti@example.com" },
  ]);
  for (const userId of [MAKER, OTHER_MAKER]) {
    await db.insert(makerProfiles).values({
      userId,
      displayName: userId,
      kind: "individual",
      postalCode: "460001",
      area: "Bedok",
      acceptingJobs: true,
      payoutsStatus: "active",
    });
    await db.insert(makerPrinters).values({
      makerUserId: userId,
      brand: "Prusa",
      model: "CORE One",
      technology: "FDM",
      buildWidthMm: 250,
      buildDepthMm: 220,
      buildHeightMm: 270,
      multiColour: false,
      printerPhotoKey: "photo",
    });
    await db
      .insert(makerStock)
      .values({ makerUserId: userId, material: "pla", colourIds: ["black"] });
  }
}

/** An order with one model, sent to MAKER. From "accepted" on, it's theirs and paid. */
export async function addOrder(set: Partial<typeof orders.$inferInsert> = {}) {
  const sentAt = new Date();
  const [order] = await db
    .insert(orders)
    .values({
      customerUserId: CUSTOMER,
      title: "Cable clip",
      pickupArea: "Bedok",
      status: "requested",
      sentAt,
      expiresAt: new Date(sentAt.getTime() + DAY_MS),
      ...set,
    })
    .returning();
  const { id: orderId, makerUserId } = order;
  await db.insert(orderLines).values({
    orderId,
    position: 0,
    name: "Cable clip",
    material: "pla",
    colourId: "black",
    quantity: 1,
  });
  await db.insert(orderCandidates).values({
    orderId,
    round: order.round,
    makerUserId: MAKER,
    state: makerUserId ? "accepted" : "waiting",
    distanceKm: 1,
  });
  if (makerUserId) {
    await db.insert(orderChats).values({ orderId, makerUserId });
    await db.insert(orderPayments).values({
      orderId,
      makerUserId,
      stripeAccountId: "acct_1",
      amountCents: 1050,
      serviceFeeCents: 50,
      quoteCents: 1000,
      status: "succeeded",
      paidAt: new Date(),
    });
  }
  return orderId;
}

/** Every test file shares one database, so each leaves it empty. */
export async function removeAll() {
  await db.delete(orders);
  await db.delete(users);
}
