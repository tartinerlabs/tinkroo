"use client";

import { cn } from "@heroui/react";
import {
  Bell,
  ChevronRight,
  CircleHelp,
  CreditCard,
  Inbox,
  Landmark,
  type LucideIcon,
  ShieldCheck,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use } from "react";

type Item = { href: Route; label: string; icon: LucideIcon };

const HOME = "/dashboard/settings";

const GROUPS: { label?: string; makerOnly?: boolean; items: Item[] }[] = [
  {
    label: "You",
    items: [
      { href: `${HOME}/account`, label: "Account", icon: UserRound },
      { href: `${HOME}/notifications`, label: "Notifications", icon: Bell },
      {
        href: `${HOME}/privacy`,
        label: "Privacy and safety",
        icon: ShieldCheck,
      },
    ],
  },
  {
    label: "Shopping",
    items: [
      { href: `${HOME}/ordering`, label: "Ordering", icon: ShoppingBag },
      {
        href: `${HOME}/payments`,
        label: "Payments and receipts",
        icon: CreditCard,
      },
    ],
  },
  {
    label: "Maker",
    makerOnly: true,
    items: [
      {
        href: "/maker/settings/requests",
        label: "Print requests",
        icon: Inbox,
      },
      { href: "/maker/settings/payouts", label: "Payouts", icon: Landmark },
    ],
  },
  {
    items: [
      { href: `${HOME}/help`, label: "Help and legal", icon: CircleHelp },
    ],
  },
];

type Props = { isMaker: Promise<boolean> };

/**
 * The sections of Settings, beside the open one. On narrow screens it is the
 * whole page at /dashboard/settings, and hidden once a section is open.
 */
export function SettingsNav({ isMaker }: Props) {
  // The path suspends during prerender, so the fallback marks nothing current
  return (
    <Suspense fallback={<Nav />}>
      <CurrentNav isMaker={isMaker} />
    </Suspense>
  );
}

function CurrentNav({ isMaker }: Props) {
  const pathname = usePathname();
  return <Nav pathname={pathname} isMaker={use(isMaker)} />;
}

function Nav({
  pathname,
  isMaker = false,
}: {
  pathname?: string;
  isMaker?: boolean;
}) {
  const isHome = pathname === HOME;
  return (
    <nav
      aria-label="Settings"
      className={cn(
        "flex-col gap-6 lg:flex lg:w-56 lg:shrink-0",
        isHome ? "flex" : "hidden",
      )}
    >
      {isHome ? (
        <h1 className="font-bold text-2xl lg:hidden">Settings</h1>
      ) : null}
      {GROUPS.filter((group) => isMaker || !group.makerOnly).map((group) => (
        <div
          key={group.label ?? group.items[0].href}
          className="flex flex-col gap-1"
        >
          {group.label ? (
            <p className="px-4 pb-1 text-muted text-sm">{group.label}</p>
          ) : null}
          {group.items.map(({ href, label, icon: Icon }) => {
            // Wide screens show Account at the settings address itself
            const isCurrent =
              pathname === href || pathname?.startsWith(`${href}/`);
            const isDefault = isHome && href === `${HOME}/account`;
            return (
              <Link
                key={href}
                href={href}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-xl px-4 font-medium text-sm hover:bg-default",
                  isCurrent && "bg-default font-semibold",
                  isDefault && "lg:bg-default lg:font-semibold",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={cn("size-4.5", !isCurrent && "text-muted")}
                />
                <span className="flex-1">{label}</span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-muted lg:hidden"
                />
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
