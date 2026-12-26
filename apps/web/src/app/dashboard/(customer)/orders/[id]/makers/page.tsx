import { Breadcrumbs, Skeleton } from "@heroui/react";
import { getMyOrder } from "@web/lib/data/orders/customer-orders";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { MakerPicker } from "../../../components/maker-picker";
import { PrintAgainButton } from "../components/print-again-button";

export const metadata: Metadata = { title: "Choose Makers again" };

export default function ChooseAgainPage({
  params,
}: PageProps<"/dashboard/orders/[id]/makers">) {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <ChooseAgain params={params} />
      </Suspense>
    </div>
  );
}

async function ChooseAgain({
  params,
}: Pick<PageProps<"/dashboard/orders/[id]/makers">, "params">) {
  const { id } = await params;
  const order = await getMyOrder(id);
  if (!order) notFound();
  // Only an expired or released order goes out again.
  if (order.status !== "expired" && order.status !== "released")
    redirect(`/dashboard/orders/${encodeURIComponent(id)}`);

  return (
    <>
      <Breadcrumbs>
        <Breadcrumbs.Item href="/dashboard/orders">Orders</Breadcrumbs.Item>
        <Breadcrumbs.Item href={`/dashboard/orders/${encodeURIComponent(id)}`}>
          <span className="font-mono tabular-nums">{id}</span>
        </Breadcrumbs.Item>
        <Breadcrumbs.Item>Choose Makers</Breadcrumbs.Item>
      </Breadcrumbs>
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Choose other Makers</h1>
        <p className="text-muted text-sm">
          {order.title} goes out again, to up to 5 new Makers.
        </p>
      </header>
      <MakerPicker
        mode={{
          kind: "order",
          orderId: id,
          askedBefore: order.askedBefore.map((m) => m.displayName),
          putBack: (
            <PrintAgainButton order={order} label="Put these back in my cart" />
          ),
        }}
      />
    </>
  );
}
