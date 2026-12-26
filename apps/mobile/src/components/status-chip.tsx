import { statusLabel } from "@mobile/data/mock";
import type { OrderStatus } from "@mobile/data/types";
import { Chip } from "heroui-native";

const colorFor = {
  requested: "default",
  expired: "warning",
  released: "warning",
  accepted: "accent",
  printing: "accent",
  ready: "success",
  collected: "default",
} as const;

/** `awaitingPayment` shows an accepted order as waiting for the customer to pay. */
export function StatusChip({
  status,
  awaitingPayment = false,
}: {
  status: OrderStatus;
  awaitingPayment?: boolean;
}) {
  return (
    <Chip
      size="sm"
      variant={status === "collected" ? "tertiary" : "soft"}
      color={awaitingPayment ? "warning" : (colorFor[status] ?? "default")}
    >
      <Chip.Label>
        {awaitingPayment ? "Payment due" : statusLabel(status)}
      </Chip.Label>
    </Chip>
  );
}
