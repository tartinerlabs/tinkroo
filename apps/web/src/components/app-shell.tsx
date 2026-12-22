"use client";

import { Avatar, buttonVariants, Chip, Dropdown, Label } from "@heroui/react";
import { Sidebar, useSidebar } from "@heroui-pro/react";
import { BrandLogo } from "@web/components/brand-logo";
import { logOut } from "@web/lib/auth-client";
import {
  Bookmark,
  ChevronDown,
  House,
  Inbox,
  ListChecks,
  LogIn,
  LogOut,
  type LucideIcon,
  Package,
  Printer,
  Settings,
  ShoppingBag,
  ShoppingCart,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { type ReactNode, Suspense, use, useEffect, useTransition } from "react";

type Side = "customer" | "owner";

type NavItem = {
  href: Route;
  label: string;
  icon: LucideIcon;
};

const NAV: Record<Side, NavItem[]> = {
  customer: [
    { href: "/dashboard", label: "Home", icon: House },
    { href: "/dashboard/saved", label: "Saved", icon: Bookmark },
    { href: "/dashboard/cart", label: "Cart", icon: ShoppingCart },
    { href: "/dashboard/orders", label: "Orders", icon: Package },
  ],
  owner: [
    { href: "/maker/requests", label: "Requests", icon: Inbox },
    { href: "/maker/jobs", label: "My jobs", icon: ListChecks },
    { href: "/maker/profile", label: "Profile", icon: Printer },
  ],
};

/** Set up as a Maker, and the requests waiting in Maker mode. */
export type MakerState = { isMaker: boolean; waiting: number };

/** The signed-in account, read on the server by the layout. */
type User = { name: string; image?: string | null };

/** Trailing counts per nav href, e.g. open requests. Usually Suspense-wrapped server components. */
type NavChips = Partial<Record<string, ReactNode>>;

/** Where each mode's links start: shopping under /dashboard, Maker under /maker. */
const BASE: Record<Side, "/dashboard" | "/maker"> = {
  customer: "/dashboard",
  owner: "/maker",
};

/**
 * Navigation and page frame for one mode: shopping ("customer") or Maker
 * ("owner"). One account, two modes, like Airbnb's "Switch to hosting":
 * the switch sits at the bottom of the sidebar.
 */
export function AppShell({
  side,
  user,
  maker,
  chips,
  headerEnd,
  children,
}: {
  side: Side;
  /**
   * Not awaited, so the frame renders before the session is read. Null when
   * logged out.
   */
  user: Promise<User | null>;
  /**
   * Whether the account is set up as a Maker, so the switch offers Maker mode
   * or to become one, and how many requests wait for it there.
   */
  maker: Promise<MakerState>;
  chips?: NavChips;
  /** Shown at the right of the top bar, e.g. the notifications bell. */
  headerEnd?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();

  // HeroUI menu items aren't <Link>s, so warm this side's pages and the other side's home by hand.
  useEffect(() => {
    const other = side === "customer" ? "owner" : "customer";
    for (const { href } of NAV[side]) router.prefetch(href);
    router.prefetch(NAV[other][0].href);
  }, [router, side]);

  // Coming back to this tab fetches the page's data again, so changes made
  // elsewhere (another device, a Maker's reply) show up. Moving to another
  // page fetches fresh data anyway.
  const [, startTransition] = useTransition();
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible")
        startTransition(() => router.refresh());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);

  return (
    <Sidebar.Provider navigate={(href) => router.push(href as Route)}>
      <Sidebar>
        <Sidebar.Header>
          <Brand side={side} />
        </Sidebar.Header>
        <Sidebar.Content>
          <NavMenu side={side} chips={chips} />
        </Sidebar.Content>
        <Suspense fallback={null}>
          <ModeSwitch side={side} maker={maker} />
          <AccountMenu user={user} />
        </Suspense>
        <Sidebar.Rail />
      </Sidebar>
      <Sidebar.Mobile>
        <Sidebar.Header>
          <Brand side={side} />
        </Sidebar.Header>
        <Sidebar.Content>
          <NavMenu side={side} chips={chips} />
        </Sidebar.Content>
        <Suspense fallback={null}>
          <ModeSwitch side={side} maker={maker} />
          <AccountMenu user={user} />
        </Suspense>
      </Sidebar.Mobile>
      <Sidebar.Main className="min-w-0 bg-background">
        <div className="flex h-14 items-center gap-2 px-4 md:px-6">
          <Sidebar.Trigger aria-label="Toggle navigation" />
          <div className="md:hidden">
            <Brand side={side} />
          </div>
          {headerEnd ? <div className="ml-auto">{headerEnd}</div> : null}
        </div>
        <div className="w-full px-4 pt-2 pb-12 md:px-8">{children}</div>
      </Sidebar.Main>
    </Sidebar.Provider>
  );
}

function Brand({ side }: { side: Side }) {
  const { collapsible, isMobile, isOpen } = useSidebar();
  const compact = collapsible === "icon" && !isMobile && !isOpen;
  return (
    <div className="flex items-center gap-2 px-1 py-2">
      <Link href={NAV[side][0].href}>
        <BrandLogo compact={compact} />
      </Link>
      {side === "owner" && !compact ? (
        <Chip size="sm" variant="primary">
          MAKER
        </Chip>
      ) : null}
    </div>
  );
}

/** The switch to the other mode, or to becoming a Maker. */
function ModeSwitch({
  side,
  maker,
}: {
  side: Side;
  maker: Promise<MakerState>;
}) {
  const { isMaker, waiting } = use(maker);
  const { collapsible, isMobile, isOpen } = useSidebar();
  const compact = collapsible === "icon" && !isMobile && !isOpen;
  const to =
    side === "owner"
      ? { href: "/dashboard", label: "Switch to shopping", icon: ShoppingBag }
      : isMaker
        ? { href: "/maker/requests", label: "Switch to Maker", icon: Printer }
        : { href: "/maker/onboarding", label: "Become a Maker", icon: Printer };

  return (
    <div className="px-2 pt-2">
      <Link
        href={to.href as Route}
        aria-label={compact ? to.label : undefined}
        className={buttonVariants({
          fullWidth: !compact,
          isIconOnly: compact,
        })}
      >
        <to.icon className="size-4" />
        {compact ? null : to.label}
        {side === "customer" && waiting > 0 ? (
          <Chip size="sm" color="accent" variant="primary">
            <span className="tabular-nums">{waiting}</span>
            <span className="sr-only">
              {waiting === 1 ? "request waiting" : "requests waiting"}
            </span>
          </Chip>
        ) : null}
      </Link>
    </div>
  );
}

/** The signed-in person, with settings and logout, or a way to log in. */
function AccountMenu({ user }: { user: Promise<User | null> }) {
  const router = useRouter();
  const account = use(user);
  const { collapsible, isMobile, isOpen } = useSidebar();
  const compact = collapsible === "icon" && !isMobile && !isOpen;
  if (!account)
    return (
      <Sidebar.Footer className="px-2 pt-0 pb-2">
        <Link
          href="/login"
          aria-label={compact ? "Log in" : undefined}
          className={buttonVariants({
            variant: "secondary",
            fullWidth: !compact,
            isIconOnly: compact,
          })}
        >
          <LogIn className="size-4" />
          {compact ? null : "Log in"}
        </Link>
      </Sidebar.Footer>
    );
  const { name, image } = account;

  return (
    <Sidebar.Footer className="px-2 pt-0 pb-2">
      <Dropdown>
        <Dropdown.Trigger className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left outline-none hover:bg-default">
          <Avatar size="sm">
            {image && <Avatar.Image alt={name} src={image} />}
            <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
          </Avatar>
          <span
            className="truncate font-medium text-foreground text-sm"
            data-sidebar="label"
          >
            {name}
          </span>
          <ChevronDown
            className="ml-auto size-3 text-muted"
            data-sidebar="label"
          />
        </Dropdown.Trigger>
        <Dropdown.Popover placement="top start">
          <Dropdown.Menu
            aria-label="Account"
            onAction={async (key) => {
              if (key === "settings") router.push("/dashboard/settings");
              if (key === "logout") await logOut();
            }}
          >
            <Dropdown.Item id="settings" textValue="Settings">
              <div className="flex w-full items-center justify-between gap-2">
                <Label>Settings</Label>
                <Settings className="size-3.5 text-muted" />
              </div>
            </Dropdown.Item>
            <Dropdown.Item id="logout" textValue="Log out" variant="danger">
              <div className="flex w-full items-center justify-between gap-2">
                <Label>Log out</Label>
                <LogOut className="size-3.5 text-danger" />
              </div>
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </Sidebar.Footer>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function NavMenu({ side, chips }: { side: Side; chips?: NavChips }) {
  return (
    <Sidebar.Group>
      {/* The segment suspends during prerender under dynamic routes like orders/[id], so the fallback marks nothing current */}
      <Suspense fallback={<Menu side={side} chips={chips} />}>
        <CurrentMenu side={side} chips={chips} />
      </Suspense>
    </Sidebar.Group>
  );
}

function CurrentMenu({ side, chips }: { side: Side; chips?: NavChips }) {
  // The segment below the (customer) or maker layout, so /dashboard/orders/123 gives "orders".
  const segment = useSelectedLayoutSegment();
  const href = segment === null ? BASE[side] : `${BASE[side]}/${segment}`;
  const current = NAV[side].some((item) => item.href === href)
    ? href
    : undefined;
  return <Menu side={side} chips={chips} current={current} />;
}

function Menu({
  side,
  chips,
  current,
}: {
  side: Side;
  chips?: NavChips;
  current?: string;
}) {
  return (
    <Sidebar.Menu aria-label="Navigation">
      {NAV[side].map((item) => (
        <Sidebar.MenuItem
          key={item.href}
          id={item.href}
          href={item.href}
          textValue={item.label}
          isCurrent={item.href === current}
        >
          <Sidebar.MenuIcon>
            <item.icon />
          </Sidebar.MenuIcon>
          <Sidebar.MenuLabel>{item.label}</Sidebar.MenuLabel>
          {chips?.[item.href] ? (
            <Sidebar.MenuChip>{chips[item.href]}</Sidebar.MenuChip>
          ) : null}
        </Sidebar.MenuItem>
      ))}
    </Sidebar.Menu>
  );
}
