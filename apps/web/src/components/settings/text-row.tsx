import { Skeleton } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import type { ReactNode } from "react";

/** A setting row that only says something, with an optional control at its end. */
export function TextRow({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <ItemCard>
      {icon ? <ItemCard.Icon>{icon}</ItemCard.Icon> : null}
      <ItemCard.Content>
        <ItemCard.Title className="whitespace-normal">{title}</ItemCard.Title>
        {description ? (
          <ItemCard.Description className="whitespace-normal">
            {description}
          </ItemCard.Description>
        ) : null}
      </ItemCard.Content>
      {children ? <ItemCard.Action>{children}</ItemCard.Action> : null}
    </ItemCard>
  );
}

export function RowSkeleton() {
  return (
    <ItemCard aria-hidden="true">
      <ItemCard.Content className="gap-2">
        <Skeleton className="h-4 w-40 rounded-lg" />
        <Skeleton className="h-4 w-56 max-w-full rounded-lg" />
      </ItemCard.Content>
    </ItemCard>
  );
}
