import { buttonVariants, Card } from "@heroui/react";
import {
  EmptyState,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateHeader,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@heroui-pro/react";
import { listMyOrders } from "@web/lib/data";
import type { Order } from "@web/lib/data/types";
import { Box } from "lucide-react";
import { io } from "next/cache";
import Link from "next/link";
import { type OrderRow, OrdersTable } from "./orders-table";

const SG = "Asia/Singapore";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: SG });
const time = new Intl.DateTimeFormat("en-SG", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: SG,
});
const dayMonth = new Intl.DateTimeFormat("en-SG", {
  day: "numeric",
  month: "short",
  timeZone: SG,
});

/** "Today 09:12", "Yesterday" or "2 Dec", in Singapore time. */
function updatedLabel(iso: string, now: number): OrderRow["updated"] {
  const at = new Date(iso);
  const day = dayKey.format(at);
  if (day === dayKey.format(now))
    return { text: "Today", mono: time.format(at) };
  if (day === dayKey.format(now - 24 * 60 * 60 * 1000))
    return { text: "Yesterday" };
  return { mono: dayMonth.format(at) };
}

function toRow(order: Order, now: number): OrderRow {
  return {
    id: order.id,
    title: order.title,
    quantity: order.pieces,
    material: [
      ...new Set(order.lines.map((l) => l.material.toUpperCase())),
    ].join(", "),
    colour: order.colour,
    status: order.status,
    awaitingPayment:
      order.status === "accepted" && !!order.quote && !order.payment,
    owner: order.owner
      ? `${order.owner.name} · ${order.owner.area}`
      : order.status === "requested"
        ? "Waiting for a Maker"
        : "No Maker",
    updated: updatedLabel(order.updatedAt, now),
  };
}

export async function OrdersOverview() {
  const orders = await listMyOrders();

  if (orders.length === 0) {
    return (
      <Card>
        <EmptyState size="lg">
          <EmptyStateHeader>
            <EmptyStateMedia variant="icon">
              <Box />
            </EmptyStateMedia>
            <EmptyStateTitle>No orders yet</EmptyStateTitle>
            <EmptyStateDescription>
              Save a model, add it to your cart and choose Makers near you. Your
              orders show up here.
            </EmptyStateDescription>
          </EmptyStateHeader>
          <EmptyStateContent>
            <Link href="/dashboard/saved" className={buttonVariants()}>
              Go to Saved
            </Link>
          </EmptyStateContent>
        </EmptyState>
      </Card>
    );
  }

  // Read after the data so the time is per request, not prerendered
  await io();
  const now = Date.now();
  // Orders waiting on the customer (pay, or choose other Makers) come first
  const needsYou = (o: OrderRow) =>
    o.awaitingPayment || o.status === "expired" || o.status === "released";
  const rows = orders
    .map((o) => toRow(o, now))
    .sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  return <OrdersTable orders={rows} />;
}
