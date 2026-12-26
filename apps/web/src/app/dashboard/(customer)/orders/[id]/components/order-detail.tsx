import {
  Alert,
  Avatar,
  Badge,
  buttonVariants,
  Card,
  Chip,
} from "@heroui/react";
import { ModelLink } from "@web/components/model-link";
import { StatusChip } from "@web/components/status-chip";
import { getMyOrder } from "@web/lib/data/orders/customer-orders";
import type { Order, ReleaseCause } from "@web/lib/data/types";
import {
  formatDateTime,
  formatDay,
  formatDimensions,
  formatSgd,
  REPORT_LABEL,
} from "@web/lib/format";
import { Check, Clock, Lock, MapPin, MessageCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { loadOrderSearchParams } from "../search-params";
import { CancelOrderButton } from "./cancel-order-button";
import { ChangePickupButton } from "./change-pickup-button";
import { ConfirmCollectedButton } from "./confirm-collected-button";
import { DeclinePriceButton } from "./decline-price-button";
import { OrderBreadcrumbs } from "./order-breadcrumbs";
import { OrderProgress } from "./order-progress";
import { PayButton } from "./pay-button";
import { PrintAgainButton } from "./print-again-button";
import { RateButton } from "./rate-button";
import { ReportButton } from "./report-button";

const Num = ({ children }: { children: ReactNode }) => (
  <span className="tabular-nums">{children}</span>
);

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Jun Hao T." -> "Jun Hao": first names only in copy. */
const firstName = (name: string) => name.replace(/\s+\S\.$/, "");

const joinNames = (names: string[]) =>
  names.join(", ").replace(/, ([^,]*)$/, " and $1");

export async function OrderDetail({
  params,
  searchParams,
}: Pick<PageProps<"/dashboard/orders/[id]">, "params" | "searchParams">) {
  const [{ id }, { sent }] = await Promise.all([
    params,
    loadOrderSearchParams(searchParams),
  ]);
  const order = await getMyOrder(id);
  if (!order) notFound();
  const justSent = sent && order.status === "requested";
  const makerName = order.owner ? firstName(order.owner.name) : "The Maker";
  const awaitingPayment =
    order.status === "accepted" && order.quote && !order.payment;
  const canCancel = ["requested", "expired", "released"].includes(order.status);

  return (
    <>
      <OrderBreadcrumbs id={order.id} />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <header className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-semibold text-2xl">{order.title}</h1>
            <StatusChip
              status={order.status}
              awaitingPayment={!!awaitingPayment}
              customer
            />
          </div>
          <p className="text-muted text-sm">
            <span className="font-mono">{order.id}</span> ·{" "}
            {plural(order.models, "model")} · {plural(order.pieces, "piece")} ·
            Requested <Num>{formatDateTime(order.createdAt)}</Num>
          </p>
        </header>
        {canCancel ? (
          <CancelOrderButton orderId={order.id} title={order.title} />
        ) : null}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {justSent ? <SentAlert order={order} /> : null}
          {order.status === "requested" ? <WaitingCard order={order} /> : null}
          {order.status === "expired" || order.status === "released" ? (
            <ChooseAgainCard order={order} />
          ) : null}
          {awaitingPayment && order.quote ? (
            <PriceCard order={order} makerName={makerName} />
          ) : null}
          {order.status === "collected" ? (
            <CollectedCard order={order} makerName={makerName} />
          ) : null}
          {order.status === "cancelled" ? (
            <CancelledAlert order={order} />
          ) : null}
          {order.report ? <ReportAlert order={order} /> : null}
          <PickupCard order={order} makerName={makerName} />
          <OrderProgress order={order} />
        </div>
        <aside className="flex min-w-0 flex-col gap-6">
          {order.owner ? (
            <MakerCard order={order} makerName={makerName} />
          ) : null}
          {order.payment ? <PaymentCard order={order} /> : null}
          <LinesCard order={order} />
        </aside>
      </div>
    </>
  );
}

function SentAlert({ order }: { order: Order }) {
  const names = order.candidates.map((c) => c.maker.displayName);
  return (
    <Alert status="success">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Request sent</Alert.Title>
        <Alert.Description>
          {joinNames(names)} {names.length === 1 ? "has" : "have"} 24 hours to
          accept. The first one who does prints your order. Check the bell for
          updates.
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

/** Who the request went to, and how long they have. */
function WaitingCard({ order }: { order: Order }) {
  return (
    <Card aria-labelledby="waiting-h">
      <Card.Header>
        <Card.Title id="waiting-h" aria-level={2}>
          Waiting for a Maker to accept
        </Card.Title>
        {order.expiresAt ? (
          <Card.Description>
            Open until <Num>{formatDateTime(order.expiresAt)}</Num>. The first
            Maker to accept gets it.
          </Card.Description>
        ) : null}
      </Card.Header>
      <Card.Content>
        <ul className="flex flex-col divide-y divide-separator">
          {order.candidates.map(({ maker, state, note }) => (
            <li key={maker.id} className="flex items-center gap-2 py-4">
              <Avatar size="sm">
                <Avatar.Fallback>{maker.initials}</Avatar.Fallback>
              </Avatar>
              <div className="min-w-0 grow">
                <p className="font-medium">{maker.displayName}</p>
                <p className="text-sm text-muted">
                  {state === "declined" && note ? note : maker.area}
                </p>
              </div>
              <Chip
                size="sm"
                variant="soft"
                color={state === "declined" ? "danger" : "default"}
              >
                {state === "declined" ? "Declined" : "Waiting"}
              </Chip>
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card>
  );
}

const AGAIN_TITLE: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} can't print it`,
  priceDeclined: (maker) => `You declined ${maker}'s price`,
  notPaid: () => "You didn't pay in 24 hours",
};

/** After an expiry or a release: send it to other Makers. */
function ChooseAgainCard({ order }: { order: Order }) {
  const release = order.status === "released" ? order.release : undefined;
  const title = release
    ? AGAIN_TITLE[release.cause](release.ownerName)
    : "No one accepted in 24 hours";
  return (
    <Card aria-labelledby="again-h">
      <Card.Header>
        <Card.Title id="again-h" aria-level={2}>
          {title}
        </Card.Title>
        <Card.Description>
          {release?.cause === "makerReleased" ? (
            <>Their reason: {release.reason}. </>
          ) : null}
          Your models and options haven't changed. Choose other Makers to send
          it to.
        </Card.Description>
      </Card.Header>
      <Card.Footer>
        <Link
          href={`/dashboard/orders/${encodeURIComponent(order.id)}/makers`}
          className={buttonVariants()}
        >
          Choose other Makers
        </Link>
      </Card.Footer>
    </Card>
  );
}

/** Accepted with a price: pay to start printing, or decline. */
function PriceCard({ order, makerName }: { order: Order; makerName: string }) {
  const quote = order.quote;
  if (!quote) return null;
  return (
    <Card aria-labelledby="price-h">
      <Card.Header>
        <Card.Title id="price-h" aria-level={2}>
          {makerName} accepted. Pay to start printing
        </Card.Title>
        <Card.Description>
          {order.expectedReadyOn ? (
            <>
              Ready by <Num>{formatDay(order.expectedReadyOn)}</Num>.{" "}
            </>
          ) : null}
          {order.payBy ? (
            <>
              Pay by <Num>{formatDateTime(order.payBy)}</Num>, or the order
              comes back to you.
            </>
          ) : null}
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4 text-sm">
        <dl className="grid grid-cols-2 gap-y-2">
          <dt className="text-muted">{makerName}'s price</dt>
          <dd className="text-right tabular-nums">
            {formatSgd(quote.totalCents)}
          </dd>
          <dt className="text-muted">Service fee</dt>
          <dd className="text-right tabular-nums">
            {formatSgd(order.serviceFeeCents)}
          </dd>
          <dt className="font-medium">Total</dt>
          <dd className="text-right font-medium tabular-nums">
            {formatSgd(quote.totalCents + order.serviceFeeCents)}
          </dd>
        </dl>
        {quote.note ? (
          <div className="rounded-xl bg-surface-secondary px-4 py-4">
            <p className="mb-1 text-muted">Note from {makerName}</p>
            <p>{quote.note}</p>
          </div>
        ) : null}
      </Card.Content>
      <Card.Footer className="flex-col gap-2 sm:flex-row">
        <PayButton
          orderId={order.id}
          makerName={makerName}
          quoteCents={quote.totalCents}
          feeCents={order.serviceFeeCents}
        />
        <DeclinePriceButton orderId={order.id} makerName={makerName} />
      </Card.Footer>
    </Card>
  );
}

function CollectedCard({
  order,
  makerName,
}: {
  order: Order;
  makerName: string;
}) {
  return (
    <Card
      role="status"
      aria-labelledby="done-h"
      className="items-center gap-2 text-center"
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground">
        <Check />
      </span>
      <h2 id="done-h" className="font-semibold text-xl">
        Collected
      </h2>
      <p className="text-default-soft-foreground">
        You picked up your order from {makerName}
        {order.collectedAt ? (
          <>
            {" "}
            on <Num>{formatDateTime(order.collectedAt)}</Num>
          </>
        ) : null}
        . {makerName}'s address is hidden again.
      </p>
      {order.rating ? (
        <p className="text-sm text-muted">
          You rated {makerName} <Num>{order.rating.stars}</Num> out of 5.
        </p>
      ) : null}
      <div className="mt-2 grid w-full max-w-md gap-2 sm:grid-cols-2">
        {order.rating ? null : (
          <RateButton orderId={order.id} makerName={makerName} />
        )}
        <PrintAgainButton order={order} />
      </div>
    </Card>
  );
}

function CancelledAlert({ order }: { order: Order }) {
  return (
    <Alert>
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>This order was cancelled</Alert.Title>
        <Alert.Description>
          {order.cancelledAt ? (
            <>
              Cancelled <Num>{formatDateTime(order.cancelledAt)}</Num>.{" "}
            </>
          ) : null}
          No Maker will print it.
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

function ReportAlert({ order }: { order: Order }) {
  if (!order.report) return null;
  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>You reported a problem</Alert.Title>
        <Alert.Description>
          {REPORT_LABEL[order.report.reason]}, on{" "}
          <Num>{formatDateTime(order.report.at)}</Num>. We hold the Maker's
          payment while we sort it out.
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

function PickupCard({ order, makerName }: { order: Order; makerName: string }) {
  if (["collected", "cancelled", "expired", "released"].includes(order.status))
    return null;

  if (order.status === "ready" && order.pickup) {
    return (
      <Card aria-labelledby="pickup-h">
        <Card.Header>
          <Card.Title id="pickup-h" aria-level={2}>
            Ready to collect
          </Card.Title>
        </Card.Header>
        <Card.Content className="gap-4">
          <div className="flex gap-2">
            <MapPin />
            <div>
              <p className="font-medium font-mono tabular-nums">
                {order.pickup.postalCode}
              </p>
              <p className="text-sm text-muted">{order.owner?.area}</p>
            </div>
          </div>
          {order.pickup.window ? (
            <div className="flex gap-2">
              <Clock />
              <div>
                <p className="font-medium tabular-nums">
                  {order.pickup.window}
                </p>
                <p className="text-sm text-muted">
                  {makerName} will be home in this window
                </p>
              </div>
            </div>
          ) : null}
          {order.collectionCode ? (
            <div className="rounded-xl bg-surface-secondary p-4 text-center">
              <p className="text-sm text-muted">Show this code at pickup</p>
              <p className="mt-1 font-mono text-3xl tabular-nums tracking-widest">
                {order.collectionCode}
              </p>
            </div>
          ) : null}
        </Card.Content>
        <Card.Footer>
          {order.handedOverAt ? (
            <ConfirmCollectedButton orderId={order.id} />
          ) : (
            <ChangePickupButton
              orderId={order.id}
              makerName={makerName}
              current={order.pickup.window}
            />
          )}
        </Card.Footer>
      </Card>
    );
  }

  return (
    <Card aria-labelledby="pickup-h">
      <Card.Header className="flex-row items-start gap-2">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-default">
          <MapPin />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <Card.Title id="pickup-h" aria-level={2}>
            Pickup {order.owner ? `in ${order.owner.area}` : "near you"}
          </Card.Title>
          <Card.Description>
            The postal code, a pickup window and your collection code show here
            once your order is ready.
          </Card.Description>
          <span className="mt-2 flex items-center gap-2 text-sm text-muted">
            <Lock />
            Hidden until ready
          </span>
        </div>
      </Card.Header>
    </Card>
  );
}

function MakerCard({ order, makerName }: { order: Order; makerName: string }) {
  const owner = order.owner;
  if (!owner) return null;
  const chat = order.chat;
  const canOpenChat = chat && chat.state !== "deleted";
  return (
    <Card aria-labelledby="owner-h">
      <Card.Header>
        <Card.Title id="owner-h" aria-level={2}>
          Your Maker
        </Card.Title>
      </Card.Header>
      <Card.Content className="flex-row items-center gap-2">
        <Avatar className="size-11">
          <Avatar.Fallback>{owner.initials}</Avatar.Fallback>
        </Avatar>
        <div>
          <p className="font-medium">{owner.name}</p>
          <p className="text-sm text-muted">
            {owner.area} · {owner.printer} ·{" "}
            <Num>{plural(owner.printsDone, "print")}</Num>
          </p>
        </div>
      </Card.Content>
      {canOpenChat ? (
        <Card.Footer>
          <Badge.Anchor className="w-full">
            <Link
              href={`/dashboard/orders/${encodeURIComponent(order.id)}/chat`}
              className={buttonVariants({
                variant: "secondary",
                fullWidth: true,
              })}
            >
              <MessageCircle />
              {chat.state === "read_only"
                ? "View messages"
                : `Message ${makerName}`}
            </Link>
            {chat.unread > 0 ? (
              <Badge color="danger" size="sm">
                <span className="tabular-nums">{chat.unread}</span>
                <span className="sr-only"> unread</span>
              </Badge>
            ) : null}
          </Badge.Anchor>
        </Card.Footer>
      ) : null}
    </Card>
  );
}

function PaymentCard({ order }: { order: Order }) {
  const { payment } = order;
  if (!payment) return null;
  return (
    <Card aria-labelledby="payment-h">
      <Card.Header>
        <Card.Title id="payment-h" aria-level={2}>
          Paid {formatSgd(payment.totalCents)}
        </Card.Title>
        <Card.Description>
          <Num>{formatDateTime(payment.at)}</Num>
        </Card.Description>
      </Card.Header>
      <Card.Footer className="flex-col gap-2">
        {/* A plain link: it leaves Tinkroo for Stripe's receipt */}
        <a
          href={`/api/receipts/${order.id}`}
          className={buttonVariants({ variant: "tertiary", fullWidth: true })}
        >
          View receipt
        </a>
        {order.report ? null : <ReportButton orderId={order.id} />}
      </Card.Footer>
    </Card>
  );
}

function LinesCard({ order }: { order: Order }) {
  return (
    <Card aria-labelledby="models-h">
      <Card.Header>
        <Card.Title id="models-h" aria-level={2}>
          {order.models === 1 ? "Model" : "Models"}
        </Card.Title>
      </Card.Header>
      <Card.Content>
        <ul className="flex flex-col divide-y divide-separator">
          {order.lines.map((line) => (
            <li key={line.id} className="flex flex-col gap-1 py-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium">{line.name}</span>
                <span className="font-mono text-muted tabular-nums">
                  ×{line.quantity}
                </span>
              </div>
              <span className="flex items-center gap-2 text-muted">
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-full border border-border"
                  style={{ backgroundColor: line.colour.hex }}
                />
                {line.material.toUpperCase()}, {line.colour.name}
                {line.sizeMm ? (
                  <span className="font-mono">
                    {" "}
                    · {formatDimensions(line.sizeMm)}
                  </span>
                ) : null}
              </span>
              {line.sourceUrl ? <ModelLink url={line.sourceUrl} /> : null}
              {line.note ? (
                <p className="text-muted">Your note: {line.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </Card.Content>
    </Card>
  );
}
