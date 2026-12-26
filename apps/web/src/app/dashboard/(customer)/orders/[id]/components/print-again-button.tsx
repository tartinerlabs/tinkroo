"use client";

import { Button, toast } from "@heroui/react";
import type { Order } from "@web/lib/data/types";
import { modelSite } from "@web/lib/format";
import { useRouter } from "next/navigation";
import { useCustomerStore } from "../../../components/customer-store";

/** Puts every model from an order back in the cart, as it was ordered. */
export function PrintAgainButton({
  order,
  label = "Print again",
}: {
  order: Order;
  label?: string;
}) {
  const router = useRouter();
  const { upsertLine } = useCustomerStore();

  const again = () => {
    for (const line of order.lines) {
      upsertLine({
        modelId: `${order.id}-${line.id}`,
        model: {
          id: `${order.id}-${line.id}`,
          name: line.name,
          source: line.sourceUrl ? modelSite(line.sourceUrl) : "Your file",
          url: line.sourceUrl,
          hex: line.colour.hex,
          sizeMm: line.sizeMm,
          gramsEach: line.gramsEach,
          minutesEach: line.minutesEach,
        },
        material: line.material,
        colourId: line.colour.id,
        qty: line.quantity,
        note: line.note,
      });
    }
    const n = order.lines.length;
    toast(`Added ${n} ${n === 1 ? "model" : "models"} to your cart`, {
      description: `Add the ${n === 1 ? "file" : "files"} again to send.`,
    });
    router.push("/dashboard/cart");
  };

  return (
    <Button variant="secondary" fullWidth onPress={again}>
      {label}
    </Button>
  );
}
