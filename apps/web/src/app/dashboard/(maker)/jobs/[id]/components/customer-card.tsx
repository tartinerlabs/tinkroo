import { Avatar, Card, Chip } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import brand from "@tinkroo/brand";
import type { Job } from "@web/lib/data/types";
import { formatKm } from "@web/lib/format";
import { MessageSquare } from "lucide-react";
import NextLink from "next/link";

/** Who the order is for, and the way into the order chat. */
export function CustomerCard({ job }: { job: Job }) {
  const { customer, unread, chatState } = job;
  const isReadOnly = chatState === "read_only" || chatState === "deleted";
  const label = isReadOnly ? "Read chat" : `Chat with ${customer.firstName}`;

  return (
    <Card
      role="region"
      aria-label="Customer"
      className="flex-row flex-wrap items-center gap-2"
    >
      <Avatar>
        <Avatar.Fallback>{customer.initials}</Avatar.Fallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{customer.name}</div>
        <div className="text-sm text-muted">
          {customer.area} ·{" "}
          <span className="font-mono tabular-nums">
            {formatKm(customer.distanceKm)}
          </span>{" "}
          ·{" "}
          <span className="font-mono tabular-nums">{customer.ordersCount}</span>{" "}
          {customer.ordersCount === 1 ? "order" : "orders"} on {brand.name}
        </div>
      </div>
      <NextLink
        href={`/dashboard/jobs/${job.id}/chat`}
        aria-label={
          unread > 0
            ? `${label}, ${unread} unread ${unread === 1 ? "message" : "messages"}`
            : undefined
        }
        className={buttonVariants({ variant: "outline" })}
      >
        <MessageSquare aria-hidden="true" />
        {label}
        {unread > 0 && (
          <Chip size="sm" color="accent" variant="primary" aria-hidden="true">
            <Chip.Label className="tabular-nums">{unread}</Chip.Label>
          </Chip>
        )}
      </NextLink>
    </Card>
  );
}
