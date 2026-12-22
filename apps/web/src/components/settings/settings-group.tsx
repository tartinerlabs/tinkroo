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
      <ItemCardGroup className="overflow-hidden **:data-[slot=button]:h-11 **:data-[slot=item-card-description]:text-sm **:data-[slot=item-card-icon]:size-5 **:data-[slot=item-card-icon]:bg-transparent **:data-[slot=item-card-title]:text-base **:data-[slot=item-card]:gap-4 **:data-[slot=item-card]:px-6 **:data-[slot=item-card]:py-4 **:data-[slot=select-trigger]:h-11 **:data-[slot=select-trigger]:items-center [&_[data-slot=item-card-icon]_svg]:size-5">
        {children}
      </ItemCardGroup>
      {note ? <p className="text-muted text-sm">{note}</p> : null}
    </section>
  );
}
