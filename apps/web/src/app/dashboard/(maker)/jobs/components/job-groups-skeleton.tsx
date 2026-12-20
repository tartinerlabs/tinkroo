import { Card, Skeleton } from "@heroui/react";

/** Placeholder for the grouped job tables while they load. */
export function JobGroupsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Loading your jobs</span>
      {[2, 1].map((rows, group) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder
          key={group}
          className="flex flex-col gap-4"
        >
          <Skeleton className="h-5 w-40 rounded-md" />
          <Card className="gap-4">
            {Array.from({ length: rows }, (_, row) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder
                key={row}
                className="flex items-center gap-2"
              >
                <Skeleton className="size-10 shrink-0 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-48 max-w-full rounded" />
                  <Skeleton className="h-3 w-20 rounded" />
                </div>
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
