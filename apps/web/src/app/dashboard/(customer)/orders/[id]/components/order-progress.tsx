"use client";

import { Card } from "@heroui/react";
import {
  TimelineContent,
  TimelineItem,
  TimelineMarker,
  TimelineRoot,
} from "@heroui-pro/react";
import type { Order, OrderStatus, ReleaseCause } from "@web/lib/data/types";
import { formatDateTime, formatDay } from "@web/lib/format";
import { Check, X } from "lucide-react";
import type { ReactNode } from "react";

type StepState = "done" | "current" | "upcoming" | "stopped";

type Step = {
  key: string;
  title: string;
  state: StepState;
  at?: string;
  detail?: ReactNode;
};

const RELEASED_STEP: Record<ReleaseCause, (maker: string) => string> = {
  makerReleased: (maker) => `${maker} accepted, then couldn't print it`,
  priceDeclined: (maker) => `You declined ${maker}'s price`,
  notPaid: () => "You didn't pay in 24 hours",
};

const RANK: Partial<Record<OrderStatus, number>> = {
  requested: 0,
  released: 0,
  expired: 0,
  accepted: 1,
  printing: 2,
  ready: 3,
  collected: 4,
};

const TIMELINE_STATUS = {
  done: "default",
  current: "current",
  upcoming: "muted",
  stopped: "muted",
} as const;

const Num = ({ children }: { children: ReactNode }) => (
  <span className="tabular-nums">{children}</span>
);

function steps(order: Order): Step[] {
  const lastAt = (s: OrderStatus) =>
    order.events.findLast((e) => e.status === s)?.at;
  const owner = order.owner?.name;
  const list: Step[] = [
    {
      key: "requested",
      title: "Requested",
      state: "done",
      at: order.events[0]?.at ?? order.createdAt,
    },
  ];

  if (order.release) {
    list.push({
      key: "released",
      title: RELEASED_STEP[order.release.cause](order.release.ownerName),
      state: "stopped",
      at: order.release.at,
    });
  }

  if (order.status === "cancelled") {
    list.push({
      key: "cancelled",
      title: "Cancelled",
      state: "stopped",
      at: lastAt("cancelled"),
    });
    return list;
  }

  const rank = RANK[order.status] ?? 0;
  const state = (r: number): StepState =>
    r < rank || order.status === "collected"
      ? "done"
      : r === rank
        ? "current"
        : "upcoming";
  const reached = (r: number) => state(r) !== "upcoming";
  // Between accepting and printing the customer pays: with a price, the
  // current step is Paid, then Printing once they have paid.
  const priced =
    order.status === "accepted" && !!(order.quote || order.payment);
  const printingState: StepState =
    priced && order.payment ? "current" : state(2);

  if (order.status === "requested") {
    list.push({
      key: "waiting",
      title: "Waiting for a Maker",
      state: "current",
    });
  }

  list.push({
    key: "accepted",
    title: owner && reached(1) ? `Accepted by ${owner}` : "Accepted",
    state: priced ? "done" : state(1),
    at: reached(1) ? lastAt("accepted") : undefined,
  });

  // Printing starts once the customer has paid the Maker's total.
  if (order.quote || order.payment) {
    list.push({
      key: "paid",
      title: "Paid",
      state: order.payment ? "done" : rank >= 1 ? "current" : "upcoming",
      at: order.payment?.at,
    });
  }

  const printingAt = reached(2) ? lastAt("printing") : undefined;
  list.push({
    key: "printing",
    title: "Printing",
    state: printingState,
    detail:
      printingState === "current" ? (
        <>
          {printingAt ? (
            <p className="text-sm text-muted">
              Started <Num>{formatDateTime(printingAt)}</Num>
            </p>
          ) : null}
          <p className="mt-1 text-sm text-muted">
            {owner ?? "The Maker"} marks it ready when it's done.
          </p>
        </>
      ) : undefined,
    at: printingState === "current" ? undefined : printingAt,
  });

  list.push({
    key: "ready",
    title: "Ready to collect",
    state: state(3),
    at: reached(3) ? lastAt("ready") : undefined,
    detail:
      !reached(3) && owner && order.expectedReadyOn ? (
        <p className="text-sm text-muted">
          {owner} expects <Num>{formatDay(order.expectedReadyOn)}</Num>
        </p>
      ) : undefined,
  });

  list.push({
    key: "collected",
    title: "Collected",
    state: state(4),
    at: reached(4) ? lastAt("collected") : undefined,
  });

  return list;
}

export function OrderProgress({ order }: { order: Order }) {
  return (
    <Card aria-labelledby="progress-h">
      <Card.Header>
        <Card.Title id="progress-h" aria-level={2}>
          Progress
        </Card.Title>
      </Card.Header>
      <Card.Content>
        <TimelineRoot size="sm">
          {steps(order).map((step) => (
            <TimelineItem key={step.key} status={TIMELINE_STATUS[step.state]}>
              <TimelineMarker aria-hidden="true">
                {step.state === "done" ? <Check /> : null}
                {step.state === "stopped" ? <X /> : null}
              </TimelineMarker>
              <TimelineContent>
                <p
                  className={
                    step.state === "upcoming" || step.state === "stopped"
                      ? "font-medium text-muted"
                      : "font-medium"
                  }
                >
                  {step.title}
                </p>
                {step.at ? (
                  <p className="text-sm text-muted">
                    <Num>{formatDateTime(step.at)}</Num>
                  </p>
                ) : null}
                {step.detail}
              </TimelineContent>
            </TimelineItem>
          ))}
        </TimelineRoot>
      </Card.Content>
    </Card>
  );
}
