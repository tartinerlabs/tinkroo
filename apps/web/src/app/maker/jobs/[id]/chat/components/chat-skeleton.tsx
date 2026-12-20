import { Card, Skeleton } from "@heroui/react";

/** Placeholder for the job chat while it loads. */
export function ChatSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading chat</span>
      <Skeleton className="mb-4 h-4 w-36 rounded" />
      <Skeleton className="mb-6 h-8 w-72 max-w-full rounded-lg" />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card className="min-w-0 gap-4">
          <Skeleton className="h-5 w-32 rounded" />
          {["a", "b", "c"].map((k) => (
            <div key={k} className="flex items-center gap-2">
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-40 rounded" />
                <Skeleton className="h-3 w-24 rounded" />
              </div>
            </div>
          ))}
          <Skeleton className="h-24 rounded-lg" />
        </Card>
        <Card className="h-192 min-w-0 gap-4 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-40 rounded" />
          </div>
          <Skeleton className="h-10 w-2/3 rounded-2xl" />
          <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
          <Skeleton className="h-10 w-3/5 rounded-2xl" />
        </Card>
      </div>
    </div>
  );
}
