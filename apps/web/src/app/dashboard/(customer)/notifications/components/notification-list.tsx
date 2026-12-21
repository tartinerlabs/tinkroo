"use client";

import { Badge, Card } from "@heroui/react";
import { markNotificationsReadAction } from "@web/lib/actions";
import type { OrderNotification } from "@web/lib/data/types";
import {
  Camera,
  CircleCheck,
  type LucideIcon,
  Package,
  RefreshCw,
  TimerOff,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const ICON: Record<OrderNotification["kind"], LucideIcon> = {
  accepted: CircleCheck,
  photo: Camera,
  ready: Package,
  expired: TimerOff,
  released: RefreshCw,
};

const SG = "Asia/Singapore";
const sgDay = new Intl.DateTimeFormat("en-CA", { timeZone: SG });
const weekday = new Intl.DateTimeFormat("en-SG", {
  weekday: "short",
  timeZone: SG,
});
const dayMonth = new Intl.DateTimeFormat("en-SG", {
  day: "numeric",
  month: "short",
  timeZone: SG,
});

/** "40 min" or "2 h" today, "Thu" this week, else "9 Dec". Same as the app. */
function when(iso: string, now: number) {
  const at = Date.parse(iso);
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (sgDay.format(at) === sgDay.format(now)) {
    if (minutes < 1) return "Now";
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h`;
  }
  if (now - at < 6 * 24 * 3_600_000) return weekday.format(at);
  return dayMonth.format(at);
}

/**
 * Opening the list reads everything. The unread marks stay while it is open,
 * as in the app; the bell clears straight away.
 */
export function NotificationList({
  items,
  now,
}: {
  items: OrderNotification[];
  now: number;
}) {
  const [unread] = useState(
    () => new Set(items.filter((n) => !n.read).map((n) => n.id)),
  );

  useEffect(() => {
    if (unread.size > 0) markNotificationsReadAction();
  }, [unread]);

  return (
    <Card className="p-0">
      <ul
        aria-label="Notifications"
        className="flex flex-col divide-y divide-separator"
      >
        {items.map((n) => {
          const Icon = ICON[n.kind];
          const isUnread = unread.has(n.id);
          return (
            <li key={n.id}>
              <Link
                href={
                  n.kind === "photo"
                    ? `/dashboard/orders/${encodeURIComponent(n.orderId)}/chat`
                    : `/dashboard/orders/${encodeURIComponent(n.orderId)}`
                }
                className="flex items-start gap-2 px-4 py-4 outline-none hover:bg-default focus-visible:bg-default"
              >
                <Badge.Anchor>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-default">
                    <Icon className="size-4" />
                  </span>
                  {isUnread ? <Badge color="accent" size="sm" /> : null}
                </Badge.Anchor>
                <span className="flex min-w-0 grow flex-col">
                  <span className={isUnread ? "font-medium" : ""}>
                    {n.text}
                  </span>
                  <span className="font-mono text-sm text-muted">{n.code}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-sm text-muted tabular-nums">
                  {when(n.at, now)}
                  {isUnread ? <span className="sr-only">Unread</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
