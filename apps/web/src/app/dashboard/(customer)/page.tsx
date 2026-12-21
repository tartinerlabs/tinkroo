import { buttonVariants, Card, Skeleton } from "@heroui/react";
import { StatusChip } from "@web/components/status-chip";
import { getCurrentUser, listMyOrders, type Order } from "@web/lib/data";
import { formatSgd, isActive } from "@web/lib/format";
import { ChevronRight } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CartAndSaved } from "./components/cart-and-saved";
import { IDEAS } from "./components/ideas";
import { ModelCard } from "./components/model-card";
import { SavedRow } from "./components/saved-row";
import { WaysToAdd } from "./components/ways-to-add";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Overview</h1>
        <p className="text-muted text-sm">
          What needs you, and where your orders are.
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
            <Orders />
          </Suspense>
          <SavedRow />
          <section aria-labelledby="home-intro" className="flex flex-col gap-2">
            <h2 id="home-intro" className="font-semibold text-xl">
              Get it 3D printed by a Maker near you
            </h2>
            <p className="text-muted">
              Add a model you like, choose a Maker nearby, and collect it.
            </p>
          </section>
          <WaysToAdd />
          <section aria-labelledby="home-ideas" className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="home-ideas" className="font-semibold text-lg">
                Ideas to start with
              </h2>
              <Link href="/dashboard/browse" className="text-sm">
                Browse all
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-x-2 gap-y-6 sm:grid-cols-4">
              {IDEAS.map(({ model, category }) => (
                <li key={model.id}>
                  <ModelCard model={model} caption={category} />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <CartAndSaved />
      </div>
    </div>
  );
}

const orderHref = (o: Order, rest: "" | "/makers" | "/chat" = "") =>
  `/dashboard/orders/${encodeURIComponent(o.id)}${rest}` as const;

/** The one thing the customer should do next on an order, if any. */
function nextStep(
  o: Order,
): { text: string; href: ReturnType<typeof orderHref> } | null {
  if (o.status === "accepted" && o.quote && !o.payment)
    return {
      text: `Pay ${formatSgd(o.quote.totalCents + o.serviceFeeCents)} so ${o.owner?.name ?? "the Maker"} can start`,
      href: orderHref(o),
    };
  if (o.status === "ready")
    return { text: "Ready to collect", href: orderHref(o) };
  if (o.status === "expired" || o.status === "released")
    return { text: "Choose other Makers", href: orderHref(o, "/makers") };
  if (o.chat && o.chat.unread > 0)
    return {
      text: `${o.chat.unread} new ${o.chat.unread === 1 ? "message" : "messages"}`,
      href: orderHref(o, "/chat"),
    };
  return null;
}

async function Orders() {
  // Orders need an account; Saved and the cart don't.
  if (!(await getCurrentUser()))
    return (
      <Card>
        <Card.Header>
          <Card.Title>Your orders</Card.Title>
          <Card.Description>
            Log in to send your cart to Makers and follow your orders.
          </Card.Description>
        </Card.Header>
        <Card.Footer>
          <Link href="/login" className={buttonVariants()}>
            Log in
          </Link>
        </Card.Footer>
      </Card>
    );
  const orders = await listMyOrders();
  const todo = orders.flatMap((o) => {
    const step = nextStep(o);
    return step ? [{ order: o, ...step }] : [];
  });
  const active = orders.filter(isActive);

  return (
    <>
      <Card className="p-0">
        <Card.Header className="px-4 pt-4">
          <Card.Title>Needs you</Card.Title>
        </Card.Header>
        {todo.length === 0 ? (
          <p className="px-4 pb-4 text-muted text-sm">
            Nothing right now. We'll let you know when a Maker replies.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-separator">
            {todo.map(({ order, text, href }) => (
              <Row key={order.id} href={href}>
                <span className="font-medium">{text}</span>
                <span className="text-muted text-sm">
                  {order.title} ·{" "}
                  <span className="font-mono tabular-nums">{order.id}</span>
                </span>
              </Row>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-0">
        <Card.Header className="flex-row items-center justify-between px-4 pt-4">
          <Card.Title>Active orders</Card.Title>
          <Link href="/dashboard/orders" className="text-sm">
            All orders
          </Link>
        </Card.Header>
        {active.length === 0 ? (
          <p className="px-4 pb-4 text-muted text-sm">
            No active orders. Add a model from Saved to your cart to start one.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-separator">
            {active.slice(0, 5).map((o) => (
              <Row key={o.id} href={orderHref(o)}>
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium">{o.title}</span>
                  <StatusChip status={o.status} />
                </span>
                <span className="text-muted text-sm">
                  <span className="font-mono tabular-nums">{o.id}</span>
                  {o.owner ? ` · ${o.owner.name}` : ""}
                </span>
              </Row>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Row<T extends string>({
  href,
  children,
}: {
  href: Route<T>;
  children: React.ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-2 px-4 py-4 outline-none hover:bg-default focus-visible:bg-default"
      >
        <span className="flex min-w-0 grow flex-col">{children}</span>
        <ChevronRight className="size-4 shrink-0 text-muted" />
      </Link>
    </li>
  );
}
