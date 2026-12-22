"use client";

import { ItemCard } from "@heroui-pro/react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

/** A setting row that opens a page, with a value or an arrow at its end. */
export function LinkRow({
  href,
  title,
  description,
  icon,
  value,
  isExternal = false,
}: {
  href: string;
  title: string;
  description?: string;
  icon?: ReactNode;
  value?: string;
  /** Leaves Tinkroo, so the browser loads the address itself. */
  isExternal?: boolean;
}) {
  const End = isExternal ? ArrowUpRight : ChevronRight;
  return (
    <ItemCard<"a">
      className="w-full hover:bg-default/20"
      render={(props) =>
        isExternal ? (
          <a {...props} href={href} />
        ) : (
          <Link {...props} href={href as Route} />
        )
      }
    >
      {icon ? <ItemCard.Icon>{icon}</ItemCard.Icon> : null}
      <ItemCard.Content>
        <ItemCard.Title className="whitespace-normal">{title}</ItemCard.Title>
        {description ? (
          <ItemCard.Description className="whitespace-normal">
            {description}
          </ItemCard.Description>
        ) : null}
      </ItemCard.Content>
      <ItemCard.Action className="flex items-center gap-2">
        {value ? (
          <span className="font-medium tabular-nums">{value}</span>
        ) : (
          <End aria-hidden="true" className="size-4 text-muted" />
        )}
      </ItemCard.Action>
    </ItemCard>
  );
}
