import { Card, Skeleton } from "@heroui/react";

/** Placeholder for the job detail while it loads. */
export function JobDetailSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading job</span>
      <Skeleton className="mb-4 h-4 w-36 rounded" />
      <Skeleton className="mb-8 h-8 w-64 max-w-full rounded-lg" />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card className="gap-4">
            <Skeleton className="h-4 w-full rounded" />
            {["a", "b", "c"].map((k) => (
              <div key={k} className="flex items-center gap-2">
                <Skeleton className="size-9 shrink-0 rounded-lg" />
                <Skeleton className="h-3.5 flex-1 rounded" />
              </div>
            ))}
          </Card>
          <Card className="gap-4">
            <Skeleton className="h-5 w-24 rounded" />
            <Skeleton className="h-40 rounded-xl" />
          </Card>
        </div>
        <div className="order-first flex flex-col gap-6 lg:order-none">
          <Card className="gap-4">
            <Skeleton className="h-5 w-20 rounded" />
            <Skeleton className="h-10 rounded-lg" />
            <Skeleton className="h-11 rounded-lg" />
            <Skeleton className="h-11 rounded-lg" />
          </Card>
          <Card className="flex-row items-center gap-2">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-24 rounded" />
              <Skeleton className="h-3 w-40 rounded" />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
