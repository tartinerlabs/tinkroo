"use client";

import { Button, Separator } from "@heroui/react";
import { ItemCard } from "@heroui-pro/react";
import { Fragment, type ReactNode, useState } from "react";

const FIRST = 3;

/** The first few rows of a long list, with a button to show the rest. */
export function MoreRows({
  rows,
  all,
}: {
  rows: { key: string; row: ReactNode }[];
  /** "All receipts" */
  all: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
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
          <ItemCard>
            <Button
              variant="tertiary"
              aria-expanded={isOpen}
              onPress={() => setIsOpen(!isOpen)}
            >
              {isOpen ? "Show fewer" : `${all} (${rows.length})`}
            </Button>
          </ItemCard>
        </>
      ) : null}
    </>
  );
}
