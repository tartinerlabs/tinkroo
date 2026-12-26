import { Skeleton } from "@heroui/react";
import { getOrderOptions } from "@web/lib/data/order-options";
import type { Metadata } from "next";
import { Suspense } from "react";
import { SavedView } from "./components/saved-view";

export const metadata: Metadata = { title: "Saved" };

export default function SavedPage() {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-72 rounded-2xl" />}>
      <Saved />
    </Suspense>
  );
}

async function Saved() {
  const { materials, colours } = await getOrderOptions();
  return <SavedView materials={materials} colours={colours} />;
}
