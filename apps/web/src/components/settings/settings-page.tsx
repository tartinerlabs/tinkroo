import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** One section of Settings: a way back on narrow screens, its title, its groups. */
export function SettingsPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link
          href="/dashboard/settings"
          className="flex min-h-11 items-center gap-2 self-start font-medium text-sm lg:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Settings
        </Link>
        <h1 className="font-semibold text-2xl">{title}</h1>
      </header>
      {children}
    </div>
  );
}
