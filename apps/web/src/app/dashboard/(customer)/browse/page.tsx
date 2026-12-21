import { Skeleton } from "@heroui/react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { BrowseView } from "./components/browse-view";

export const metadata: Metadata = { title: "Browse ideas" };

export default function BrowsePage() {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-2xl">Browse ideas</h1>
        <p className="text-muted text-sm">Things Makers like to print.</p>
      </header>
      <Suspense fallback={<Skeleton className="h-72 rounded-2xl" />}>
        <BrowseView />
      </Suspense>
    </div>
  );
}
