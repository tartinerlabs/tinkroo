"use client";

import { Separator } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

const SUPPORT_EMAIL = "help@tinkroo.com";

function PageRow({
  href,
  title,
  description,
}: {
  href: Route;
  title: string;
  description?: string;
}) {
  return (
    <ItemCard<"a">
      className="hover:bg-default"
      render={(props) => <Link {...props} href={href} />}
    >
      <ItemCard.Content>
        <ItemCard.Title>{title}</ItemCard.Title>
        {description ? (
          <ItemCard.Description>{description}</ItemCard.Description>
        ) : null}
      </ItemCard.Content>
      <ItemCard.Action>
        <ChevronRight aria-hidden="true" className="size-4 text-muted" />
      </ItemCard.Action>
    </ItemCard>
  );
}

export function ContactRows() {
  return (
    <>
      <PageRow
        href="/dashboard/orders"
        title="Problem with an order"
        description="Pick the order to report it"
      />
      <Separator />
      <ItemCard<"a">
        className="hover:bg-default"
        render={(props) => <a {...props} href={`mailto:${SUPPORT_EMAIL}`} />}
      >
        <ItemCard.Content>
          <ItemCard.Title>Email us</ItemCard.Title>
          <ItemCard.Description className="whitespace-normal">
            {SUPPORT_EMAIL}. We reply within 1 working day.
          </ItemCard.Description>
        </ItemCard.Content>
        <ItemCard.Action>
          <ArrowUpRight aria-hidden="true" className="size-4 text-muted" />
        </ItemCard.Action>
      </ItemCard>
    </>
  );
}

export function LegalRows() {
  return (
    <>
      <PageRow href="/terms" title="Terms" />
      <Separator />
      <PageRow href="/privacy" title="Privacy" />
    </>
  );
}
