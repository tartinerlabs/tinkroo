"use client";

import {
  Alert,
  Button,
  buttonVariants,
  Card,
  Chip,
  Table,
  toast,
  useMediaQuery,
} from "@heroui/react";
import { EmptyState } from "@heroui-pro/react";
import { isRedirect } from "@web/components/is-redirect";
import {
  declineRequestAction,
  dismissRequestAction,
  undoDeclineRequestAction,
} from "@web/lib/actions";
import type { MakerPrices, ReadyOnOption, Request } from "@web/lib/data/types";
import { formatKm } from "@web/lib/format";
import { Inbox, Pause } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { type ReactNode, useState, useTransition } from "react";
import { AcceptRequestButton } from "./accept-request-button";
import { expiresIn, requestSpec, sentTo } from "./request-format";

type Declined = { id: string; title: string };

type Shared = {
  readyOn: Record<string, ReadyOnOption[]>;
  postalCode: string;
  ownerArea: string;
  prices?: MakerPrices;
  now: number;
};

/** The Requests inbox: open requests, cleared cards, the decline undo bar and empty states. */
export function RequestBoard({
  requests,
  acceptingJobs,
  canGoLive,
  declined,
  ...shared
}: Shared & {
  requests: Request[];
  acceptingJobs: boolean;
  /** Setup is finished, so Accept new requests can be turned on. */
  canGoLive: boolean;
  /** Set when the owner just declined from the request page. */
  declined?: Declined;
}) {
  const [lastDeclined, setLastDeclined] = useState(declined);
  const [isPending, startTransition] = useTransition();

  const undo = () => {
    if (!lastDeclined) return;
    startTransition(async () => {
      try {
        const result = await undoDeclineRequestAction(lastDeclined.id);
        setLastDeclined(undefined);
        if (!result.ok) toast.danger(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        toast.danger("Couldn't undo. Check your connection and try again.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {lastDeclined && (
        <Alert status="default">
          <Alert.Content>
            <Alert.Description>
              You declined {lastDeclined.title}. The customer can still get it
              from the other Makers they asked.
            </Alert.Description>
          </Alert.Content>
          <Button
            size="sm"
            variant="ghost"
            isPending={isPending}
            onPress={undo}
          >
            Undo
          </Button>
        </Alert>
      )}

      {requests.length > 0 ? (
        <RequestsTable
          requests={requests}
          onDeclined={(r) => setLastDeclined({ id: r.id, title: r.title })}
          {...shared}
        />
      ) : acceptingJobs ? (
        <BoardEmpty
          icon={<Inbox />}
          title="No requests right now"
          body="When a customer near you chooses you for an order, it shows up here. Keep your stock up to date so more customers can choose you."
          action={{ label: "Update stock", href: "/maker/profile" }}
        />
      ) : (
        <BoardEmpty
          icon={<Pause />}
          title="You’re paused"
          body="Customers won’t see you while Accept new requests is off. Jobs you’ve already accepted aren’t affected."
          action={
            canGoLive
              ? { label: "Accept new requests", href: "/maker/profile" }
              : { label: "Finish setup", href: "/maker/onboarding" }
          }
        />
      )}
    </div>
  );
}

type ColumnId = "request" | "customer" | "expires" | "actions";

const COLUMNS: { id: ColumnId; name: string; className?: string }[] = [
  { id: "request", name: "Request" },
  { id: "customer", name: "Customer" },
  { id: "expires", name: "Time left" },
  { id: "actions", name: "Actions", className: "text-right" },
];

// Phones show only these; the request cell carries the rest.
const PHONE_COLUMNS = COLUMNS.filter(
  (c) => c.id === "request" || c.id === "actions",
);

/** Open and cleared requests as one table, newest first. */
function RequestsTable({
  requests,
  onDeclined,
  ...shared
}: Shared & {
  requests: Request[];
  onDeclined: (r: Request) => void;
}) {
  const isDesktop = useMediaQuery("(min-width: 1024px)", {
    defaultValue: true,
    initializeWithValue: false,
  });
  const columns = isDesktop ? COLUMNS : PHONE_COLUMNS;

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <Table variant="secondary">
        <Table.ScrollContainer>
          <Table.Content aria-label="Requests" className="max-lg:table-fixed">
            <Table.Header columns={columns}>
              {(c) => (
                <Table.Column
                  id={c.id}
                  isRowHeader={c.id === "request"}
                  className={c.className}
                >
                  {c.name}
                </Table.Column>
              )}
            </Table.Header>
            <Table.Body items={requests} dependencies={[columns]}>
              {(r) => (
                <Table.Row id={r.id}>
                  <Table.Collection items={columns}>
                    {(c) => (
                      <Table.Cell>
                        <RequestCell
                          column={c.id}
                          request={r}
                          isDesktop={isDesktop}
                          onDeclined={() => onDeclined(r)}
                          {...shared}
                        />
                      </Table.Cell>
                    )}
                  </Table.Collection>
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
      </Table>
    </Card>
  );
}

function RequestCell({
  column,
  request: r,
  isDesktop,
  readyOn,
  postalCode,
  ownerArea,
  prices,
  now,
  onDeclined,
}: Shared & {
  column: ColumnId;
  request: Request;
  isDesktop: boolean;
  onDeclined: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const cleared = r.state === "cleared";
  const expiry = expiresIn(r.expiresAt, now);

  const decline = () =>
    startTransition(async () => {
      try {
        const result = await declineRequestAction(r.id);
        if (result.ok) onDeclined();
        else toast.danger(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        toast.danger("Couldn't decline. Check your connection and try again.");
      }
    });

  const dismiss = () =>
    startTransition(async () => {
      try {
        const result = await dismissRequestAction(r.id);
        if (!result.ok) toast.danger(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        toast.danger("Couldn't dismiss. Check your connection and try again.");
      }
    });

  const clearedText =
    r.clearedBy === "customer_cancelled"
      ? "The customer cancelled this order"
      : "Another Maker accepted this first";

  switch (column) {
    case "request":
      return (
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-10 shrink-0 rounded-xl border border-border bg-default"
            style={
              cleared ? undefined : { backgroundColor: r.lines[0]?.colour.hex }
            }
          />
          <span className="min-w-0">
            {cleared ? (
              <span className="block truncate font-medium text-muted">
                {r.title}
              </span>
            ) : (
              <Link
                href={`/maker/requests/${r.id}`}
                className="block truncate font-medium hover:underline"
              >
                {r.title}
              </Link>
            )}
            <span className="block truncate text-muted text-sm tabular-nums">
              {cleared ? clearedText : requestSpec(r)}
            </span>
            {!isDesktop && !cleared && (
              <span
                className={`block font-mono text-sm tabular-nums ${expiry.soon ? "text-warning" : "text-muted"}`}
              >
                {expiry.text}
              </span>
            )}
          </span>
        </div>
      );
    case "customer":
      return cleared ? null : (
        <span className="text-muted text-sm">
          <span className="block">
            {r.customerArea} ·{" "}
            <span className="font-mono tabular-nums">
              {formatKm(r.distanceKm)}
            </span>
          </span>
          <span className="block">{sentTo(r.otherOwners)}</span>
        </span>
      );
    case "expires":
      return cleared ? (
        <Chip size="sm" variant="soft">
          Closed
        </Chip>
      ) : (
        <Chip
          size="sm"
          variant="soft"
          color={expiry.soon ? "warning" : "default"}
        >
          {expiry.text}
        </Chip>
      );
    case "actions":
      return (
        <div className="flex justify-end gap-2">
          {cleared ? (
            <Button
              size="sm"
              variant="outline"
              isPending={isPending}
              onPress={dismiss}
            >
              Dismiss
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                aria-label={`Decline ${r.title}`}
                isPending={isPending}
                onPress={decline}
              >
                Decline
              </Button>
              <AcceptRequestButton
                request={r}
                readyOn={readyOn[r.id] ?? []}
                postalCode={postalCode}
                ownerArea={ownerArea}
                prices={prices}
                now={now}
                label="Accept"
              />
            </>
          )}
        </div>
      );
  }
}

function BoardEmpty({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action: { label: string; href: Route };
}) {
  return (
    <Card className="p-0">
      <EmptyState size="lg" className="py-12">
        <EmptyState.Header>
          <EmptyState.Media variant="icon">{icon}</EmptyState.Media>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description className="max-w-sm">
            {body}
          </EmptyState.Description>
        </EmptyState.Header>
        <EmptyState.Content>
          <Link href={action.href} className={buttonVariants()}>
            {action.label}
          </Link>
        </EmptyState.Content>
      </EmptyState>
    </Card>
  );
}
