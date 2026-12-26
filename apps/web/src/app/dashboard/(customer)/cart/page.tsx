import { Skeleton } from "@heroui/react";
import { getOrderOptions } from "@web/lib/data/order-options";
import type { Metadata } from "next";
import { Suspense } from "react";
import { CartView } from "./components/cart-view";

export const metadata: Metadata = { title: "Cart" };

export default function CartPage() {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-64 rounded-2xl" />}>
      <Cart />
    </Suspense>
  );
}

async function Cart() {
  const { materials, colours } = await getOrderOptions();
  return <CartView materials={materials} colours={colours} />;
}
