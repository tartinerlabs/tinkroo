"use client";

import { Separator } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { ChevronRight, ChevronUp } from "lucide-react";
import { Fragment, type ReactNode, useState } from "react";

const FIRST = 3;

/** The first few rows of a long list, with a row to show the rest. */
export function MoreRows({
  rows,
  all,
}: {
  rows: { key: string; row: ReactNode }[];
  /** "All receipts" */
  all: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const End = isOpen ? ChevronUp : ChevronRight;
  return (
    <>
      {(isOpen ? rows : rows.slice(0, FIRST)).map(({ key, row }, i) => (
        <Fragment key={key}>
          {i > 0 ? <Separator /> : null}
          {row}
        </Fragment>
      ))}
      {rows.length > FIRST ? (
        <>
          <Separator />
          <ItemCard<"button">
            className="w-full text-left hover:bg-default/20"
            render={(props) => (
              <button
                {...props}
                type="button"
                aria-expanded={isOpen}
                onClick={() => setIsOpen(!isOpen)}
              />
            )}
          >
            <ItemCard.Content>
              <ItemCard.Title>{isOpen ? "Show fewer" : all}</ItemCard.Title>
            </ItemCard.Content>
            <ItemCard.Action>
              <End aria-hidden="true" className="size-4 text-muted" />
            </ItemCard.Action>
          </ItemCard>
        </>
      ) : null}
    </>
  );
}
