import { Card, Skeleton } from "@heroui/react";

/** Placeholder for a request while it loads. */
export function RequestDetailSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading request</span>
      <Skeleton className="mb-4 h-4 w-48 rounded" />
      <div className="mb-6 flex flex-col gap-2">
        <Skeleton className="h-8 w-64 max-w-full rounded-md" />
        <Skeleton className="h-4 w-96 max-w-full rounded" />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <Card.Content className="gap-4">
            {["a", "b", "c", "d"].map((k) => (
              <div key={k} className="flex items-center gap-2">
                <Skeleton className="size-9 shrink-0 rounded-lg" />
                <Skeleton className="h-4 grow rounded" />
              </div>
            ))}
          </Card.Content>
        </Card>
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <Card.Content className="gap-4">
              <Skeleton className="h-4 w-3/4 rounded" />
              <Skeleton className="h-4 w-2/3 rounded" />
              <Skeleton className="h-4 w-4/5 rounded" />
            </Card.Content>
          </Card>
          <Card>
            <Card.Content className="gap-4">
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
            </Card.Content>
          </Card>
        </div>
      </div>
    </div>
  );
}
