import { Check } from "lucide-react";

/** A tick and a word at the end of a row that's in order, e.g. "Connected". */
export function StatusMark({ children }: { children: string }) {
  return (
    <span className="flex items-center gap-1 whitespace-nowrap font-medium text-sm text-success-soft-foreground">
      <Check aria-hidden="true" className="size-4" />
      {children}
    </span>
  );
}
