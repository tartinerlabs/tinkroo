import { Chip } from "@heroui/react";
import type { OrderStatus } from "@web/lib/data/types";
import { CUSTOMER_STATUS_LABEL, STATUS_LABEL } from "@web/lib/format";

const COLOR = {
  requested: "default",
  expired: "warning",
  released: "default",
  accepted: "default",
  printing: "accent",
  ready: "success",
  collected: "default",
  cancelled: "default",
} as const;

/**
 * The one status badge used on every list and detail page. `customer` uses
 * the customer's words and marks orders that wait on them as warnings.
 */
export function StatusChip({
  status,
  customer,
  awaitingPayment,
}: {
  status: OrderStatus;
  customer?: boolean;
  /** Accepted with a price, not paid yet. Customer pages only. */
  awaitingPayment?: boolean;
}) {
  if (customer && awaitingPayment)
    return (
      <Chip color="warning" variant="soft" size="sm">
        Waiting for your payment
      </Chip>
    );
  return (
    <Chip
      color={customer && status === "released" ? "warning" : COLOR[status]}
      variant="soft"
      size="sm"
    >
      {(customer ? CUSTOMER_STATUS_LABEL : STATUS_LABEL)[status]}
    </Chip>
  );
}
