"use client";

import { Avatar, Dropdown, Label } from "@heroui/react";
import { Segment, Sidebar, useSidebar } from "@heroui-pro/react";
import { BrandLogo } from "@web/components/brand-logo";
import { authClient } from "@web/lib/auth-client";
import {
  Bookmark,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  ListChecks,
  LogOut,
  type LucideIcon,
  Package,
  Printer,
  ShoppingCart,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import posthog from "posthog-js";
import {
  type ReactNode,
  Suspense,
  use,
  useEffect,
  useState,
  useTransition,
} from "react";

type Side = "customer" | "owner";

type NavItem = {
  href: Route;
  label: string;
  icon: LucideIcon;
};

const NAV: Record<Side, NavItem[]> = {
  customer: [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/dashboard/saved", label: "Saved", icon: Bookmark },
    { href: "/dashboard/cart", label: "Cart", icon: ShoppingCart },
    { href: "/dashboard/orders", label: "Orders", icon: Package },
  ],
  owner: [
    { href: "/dashboard/requests", label: "Requests", icon: Inbox },
    { href: "/dashboard/jobs", label: "My jobs", icon: ListChecks },
    { href: "/dashboard/profile", label: "Profile", icon: Printer },
  ],
};

/** The signed-in account, read on the server by the layout. */
type User = { name: string; image?: string | null };

/** Trailing counts per nav href, e.g. open requests. Usually Suspense-wrapped server components. */
type NavChips = Partial<Record<string, ReactNode>>;

/** Navigation and page frame for one side of the marketplace. */
export function AppShell({
  side,
  user,
  chips,
  headerEnd,
  children,
}: {
  side: Side;
  /** Not awaited, so the frame renders before the session is read. */
  user: Promise<User>;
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

  // Anything this user sees that changes, on any device or tab, arrives as it
  // happens: /api/events says so and the page fetches its data again.
  const [isPending, startTransition] = useTransition();
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    const events = new EventSource("/api/events");
    let opened = false;
    events.onopen = () => {
      // After a reconnect, catch up on anything sent while it was down.
      if (opened) setChanged(true);
      opened = true;
    };
    events.onmessage = () => setChanged(true);
    return () => events.close();
  }, []);
  // One refresh at a time: changes that arrive during one refresh once more
  // when it's done, so a burst of saves doesn't refresh for each.
  useEffect(() => {
    if (!changed || isPending) return;
    setChanged(false);
    startTransition(() => router.refresh());
  }, [changed, isPending, router]);

  return (
    <Sidebar.Provider navigate={(href) => router.push(href as Route)}>
      <Sidebar>
        <Sidebar.Header>
          <Brand side={side} />
          <ModeToggle side={side} />
        </Sidebar.Header>
        <Sidebar.Content>
          <NavMenu side={side} chips={chips} />
        </Sidebar.Content>
        <Suspense fallback={null}>
          <AccountMenu user={user} />
        </Suspense>
        <Sidebar.Rail />
      </Sidebar>
      <Sidebar.Mobile>
        <Sidebar.Header>
          <Brand side={side} />
          <ModeToggle side={side} />
        </Sidebar.Header>
        <Sidebar.Content>
          <NavMenu side={side} chips={chips} />
        </Sidebar.Content>
        <Suspense fallback={null}>
          <AccountMenu user={user} />
        </Suspense>
      </Sidebar.Mobile>
      <Sidebar.Main className="min-w-0 bg-background">
        <div className="flex h-14 items-center gap-3 px-4 md:px-6">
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
  return (
    <div className="flex items-center px-1 py-2">
      <Link href={NAV[side][0].href}>
        <BrandLogo compact={collapsible === "icon" && !isMobile && !isOpen} />
      </Link>
    </div>
  );
}

// POC: one account switches between the customer and owner sides.
function ModeToggle({ side }: { side: Side }) {
  const router = useRouter();
  const { collapsible, isMobile, isOpen } = useSidebar();
  if (collapsible === "icon" && !isMobile && !isOpen) return null;

  return (
    <Segment
      aria-label="Mode"
      size="sm"
      className="w-full"
      selectedKey={side}
      onSelectionChange={(key) => {
        if (key === "customer" || key === "owner")
          router.push(NAV[key][0].href);
      }}
    >
      <Segment.Item id="customer">Customer</Segment.Item>
      <Segment.Item id="owner">Maker</Segment.Item>
    </Segment>
  );
}

/** The signed-in person, with logout. */
function AccountMenu({ user }: { user: Promise<User> }) {
  const { name, image } = use(user);

  return (
    <Sidebar.Footer className="px-2 pt-0 pb-2">
      <Dropdown>
        <Dropdown.Trigger className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left outline-none hover:bg-default">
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
              if (key !== "logout") return;
              await authClient.signOut();
              posthog.reset();
              // Full page load so no state from the signed-in session stays mounted.
              window.location.href = "/login";
            }}
          >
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
  // The segment below the (customer) or (maker) layout, so /dashboard/orders/123 gives "orders".
  const segment = useSelectedLayoutSegment();
  const href = segment === null ? "/dashboard" : `/dashboard/${segment}`;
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
