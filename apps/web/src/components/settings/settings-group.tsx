import { ItemCardGroup } from "@heroui-pro/react";
import { type ReactNode, useId } from "react";

/** A titled group of setting rows (`ItemCard`s), with a note under it. */
export function SettingsGroup({
  title,
  note,
  children,
}: {
  title: string;
  /** What the group changes and why, in a sentence or two. */
  note?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      <ItemCardGroup className="overflow-hidden">{children}</ItemCardGroup>
      {note ? <p className="text-muted text-sm">{note}</p> : null}
    </section>
  );
}
