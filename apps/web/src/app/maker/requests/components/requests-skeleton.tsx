import { Card, Skeleton } from "@heroui/react";

/** Placeholder for the Requests table while it loads. */
export function RequestsSkeleton() {
  return (
    <>
      <p className="sr-only">Loading requests</p>
      <Card aria-hidden="true" className="gap-4">
        {["a", "b", "c", "d"].map((k) => (
          <div key={k} className="flex items-center gap-2">
            <Skeleton className="size-10 shrink-0 rounded-xl" />
            <div className="grow space-y-2">
              <Skeleton className="h-4 w-2/5 rounded" />
              <Skeleton className="h-3 w-1/4 rounded" />
            </div>
            <Skeleton className="h-8 w-40 rounded-xl" />
          </div>
        ))}
      </Card>
    </>
  );
}
