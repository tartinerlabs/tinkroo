import { Avatar, buttonVariants, Card, Skeleton } from "@heroui/react";
import { PayoutsCard } from "@web/app/maker/components/payouts";
import { getOnboarding, getOwnerProfile } from "@web/lib/data/maker/setup";
import { getOrderOptions } from "@web/lib/data/order-options";
import { formatDimensions } from "@web/lib/format";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MakerProfileCard } from "./components/maker-profile-card";
import { PickupCard } from "./components/pickup-card";
import { PricesCard } from "./components/prices-card";
import { PrinterCard } from "./components/printer-card";
import { ProfileHeader } from "./components/profile-header";
import { StockCard } from "./components/stock-card";

export const metadata: Metadata = { title: "Profile and stock" };

export default function ProfilePage() {
  return (
    <div className="grid gap-6 pt-6 2xl:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-6 2xl:col-span-2">
        <Suspense fallback={<HeaderSkeleton />}>
          <Header />
        </Suspense>
        <Suspense fallback={<SectionsSkeleton />}>
          <ProfileSections />
        </Suspense>
      </div>
      <aside aria-label="How customers see you" className="2xl:pt-20">
        <Suspense fallback={<Skeleton className="h-80 rounded-2xl" />}>
          <CustomerPreview />
        </Suspense>
      </aside>
    </div>
  );
}

async function Header() {
  const [profile, onboarding] = await Promise.all([
    getOwnerProfile(),
    getOnboarding(),
  ]);
  return (
    <>
      <ProfileHeader
        initialOn={profile.acceptingJobs}
        canGoLive={onboarding.canGoLive}
      />
      <PayoutsCard state={onboarding} />
    </>
  );
}

async function ProfileSections() {
  const [profile, options] = await Promise.all([
    getOwnerProfile(),
    getOrderOptions(),
  ]);

  return (
    <>
      <StockCard
        materials={options.materials}
        stock={profile.stock}
        palette={options.palette}
      />
      <PickupCard
        area={profile.area}
        postalCode={profile.postalCode}
        areas={options.areas}
      />
      <PrinterCard
        printers={profile.printers}
        printsDone={profile.printsDone}
      />
      <MakerProfileCard profile={profile.profile} />
      <PricesCard prices={profile.prices} materials={options.materials} />
      <Card>
        <Card.Header>
          <Card.Title>Alerts</Card.Title>
          <Card.Description>
            How you hear about new requests, payments and messages.
          </Card.Description>
        </Card.Header>
        <Card.Footer>
          <Link
            href="/dashboard/settings/notifications"
            className={buttonVariants({ variant: "outline" })}
          >
            Notification settings
          </Link>
        </Card.Footer>
      </Card>
    </>
  );
}

function HeaderSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-5 w-96 max-w-full rounded-lg" />
      </div>
      <Skeleton className="h-6 w-52 rounded-lg" />
    </div>
  );
}

function SectionsSkeleton() {
  return (
    <>
      <Card aria-hidden="true" className="gap-4">
        <Skeleton className="h-5 w-40 rounded-lg" />
        <Skeleton className="h-4 w-3/4 rounded-lg" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-10 w-full rounded-lg" />
        ))}
      </Card>
      {[0, 1].map((i) => (
        <Card key={i} aria-hidden="true" className="gap-4">
          <Skeleton className="h-5 w-32 rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </Card>
      ))}
    </>
  );
}

/** The card customers see when they choose a maker, built from this page's settings. */
async function CustomerPreview() {
  const [profile, options] = await Promise.all([
    getOwnerProfile(),
    getOrderOptions(),
  ]);
  const name = profile.profile?.displayName ?? profile.name;
  const since = new Intl.DateTimeFormat("en-GB", {
    month: "short",
    year: "numeric",
  }).format(new Date(profile.makerSince));
  const stocked = profile.stock.filter((s) => s.colours.length > 0);

  return (
    <Card id="preview" className="scroll-mt-6">
      <Card.Header>
        <Card.Title>How customers see you</Card.Title>
        <Card.Description>
          Shown when they choose a Maker. Updates as you edit.
        </Card.Description>
      </Card.Header>
      <Card.Content className="gap-4">
        <div className="flex items-center gap-2">
          <Avatar aria-hidden="true">
            <Avatar.Fallback>{name.slice(0, 1).toUpperCase()}</Avatar.Fallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="text-sm text-muted">
              {profile.area || "Area not set"}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-xs text-muted">Orders done</dt>
            <dd className="font-mono font-semibold tabular-nums">
              {profile.printsDone > 0 ? profile.printsDone : "New Maker"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Making since</dt>
            <dd className="font-mono font-semibold tabular-nums">{since}</dd>
          </div>
        </dl>
        {profile.printers.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted">Printers</p>
            {profile.printers.map((printer) => (
              <p
                key={printer.id}
                className="flex justify-between gap-2 text-sm"
              >
                <span className="truncate">
                  {printer.brand} {printer.model}
                </span>
                <span className="shrink-0 font-mono text-muted tabular-nums">
                  {formatDimensions(printer.buildVolumeMm)}
                </span>
              </p>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-muted">In stock</p>
          {stocked.length === 0 ? (
            <p className="text-sm text-muted">No filament yet</p>
          ) : (
            stocked.map((s) => (
              <div
                key={s.material}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>
                  {options.materials.find((m) => m.id === s.material)?.name ??
                    s.material}
                </span>
                <span className="flex gap-1">
                  {s.colours.map((c) => (
                    <span
                      key={c.id}
                      title={c.name}
                      className="size-3.5 rounded-full border border-border"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </span>
              </div>
            ))
          )}
        </div>
        {profile.profile?.hours && (
          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted">Hours</p>
            <p className="text-sm">{profile.profile.hours}</p>
          </div>
        )}
      </Card.Content>
      <Card.Footer className="text-muted text-xs">
        Customers never see your rates, phone or postal code before you accept.
      </Card.Footer>
    </Card>
  );
}
