import {
  Alert,
  buttonVariants,
  Card,
  Chip,
  Link,
  Skeleton,
} from "@heroui/react";
import { getOnboarding, getOwnerProfile } from "@web/lib/data/maker/setup";
import { getOrderOptions } from "@web/lib/data/order-options";
import { getJob } from "@web/lib/data/orders/jobs";
import {
  getReadyOnOptions,
  getRequest,
  listRequests,
} from "@web/lib/data/orders/requests";
import { getNotificationSettings } from "@web/lib/data/settings/notifications";
import { getRequestSettings } from "@web/lib/data/settings/requests";
import type { Material, OwnerProfile } from "@web/lib/data/types";
import { formatDay } from "@web/lib/format";
import type { Metadata } from "next";
import { io } from "next/cache";
import NextLink from "next/link";
import { type ReactNode, Suspense } from "react";
import { AcceptedBanner } from "./components/accepted-banner";
import { AlertsBar } from "./components/alerts-bar";
import { RequestBoard } from "./components/request-board";
import { RequestsSkeleton } from "./components/requests-skeleton";
import { loadRequestsSearchParams } from "./search-params";

export const metadata: Metadata = { title: "Requests" };

export default function RequestsPage({
  searchParams,
}: PageProps<"/maker/requests">) {
  return (
    <div className="flex flex-col gap-6 pt-6">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 className="font-semibold text-2xl">Requests</h1>
          <p className="text-muted text-sm">
            Customers near you chose you for these. The first Maker to accept
            gets the job.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-7 w-44 rounded-full" />}>
          <AcceptingStatus />
        </Suspense>
      </header>
      <div className="grid gap-6 2xl:grid-cols-3">
        <div className="min-w-0 2xl:col-span-2">
          <Suspense fallback={<RequestsSkeleton />}>
            <RequestsData searchParams={searchParams} />
          </Suspense>
        </div>
        <aside aria-label="Your setup" className="flex flex-col gap-6">
          <Suspense fallback={<Skeleton className="h-56 rounded-2xl" />}>
            <SetupSummary />
          </Suspense>
          <Card>
            <Card.Header>
              <Card.Title>How requests work</Card.Title>
            </Card.Header>
            <Card.Content>
              <ul className="flex list-disc flex-col gap-2 pl-4 text-muted text-sm">
                <li>
                  You see the order, the customer's area and distance. Their
                  name shows after you accept.
                </li>
                <li>
                  Each request waits{" "}
                  <span className="font-mono tabular-nums">24</span> hours. The
                  first Maker to accept gets it; it clears for the others.
                </li>
                <li>
                  You take the whole order or none of it, with one total for
                  everything.
                </li>
              </ul>
            </Card.Content>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/** What decides which requests reach this maker: area, printers and stock. */
async function SetupSummary() {
  const [profile, options] = await Promise.all([
    getOwnerProfile(),
    getOrderOptions(),
  ]);
  const stocked = profile.stock.filter((s) => s.colours.length > 0);
  const rows: [string, ReactNode][] = [
    ["Area", profile.area || "Not set"],
    [
      "Printers",
      profile.printers.length > 0
        ? profile.printers.map((p) => `${p.brand} ${p.model}`).join(", ")
        : "None yet",
    ],
    [
      "In stock",
      stocked.length > 0
        ? stocked
            .map(
              (s) =>
                `${options.materials.find((m) => m.id === s.material)?.name ?? s.material} (${s.colours.length})`,
            )
            .join(", ")
        : "No filament",
    ],
  ];
  return (
    <Card>
      <Card.Header className="flex-row items-center justify-between gap-2">
        <Card.Title>You get requests for</Card.Title>
        <Link href="/maker/profile" className="text-sm">
          Edit
        </Link>
      </Card.Header>
      <Card.Content>
        <dl className="flex flex-col gap-4 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="text-muted">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Card.Content>
    </Card>
  );
}

/** "Accepting requests", the day a break ends, or "Not accepting requests" with a way to turn it on. */
async function AcceptingStatus() {
  const [{ acceptingJobs, canGoLive }, settings] = await Promise.all([
    getOnboarding(),
    getRequestSettings(),
  ]);
  if (acceptingJobs && settings?.breakUntil)
    return (
      <span className="flex items-center gap-2">
        <Chip variant="soft">
          On a break until {formatDay(settings.breakUntil)}
        </Chip>
        <Link href="/maker/settings/requests">Change</Link>
      </span>
    );
  if (acceptingJobs)
    return (
      <Chip color="success" variant="soft">
        Accepting requests
      </Chip>
    );
  return (
    <span className="flex items-center gap-2">
      <Chip variant="soft">Not accepting requests</Chip>
      <Link href={canGoLive ? "/maker/profile" : "/maker/onboarding"}>
        {canGoLive ? "Turn on" : "Finish setup"}
      </Link>
    </span>
  );
}

async function RequestsData({
  searchParams,
}: Pick<PageProps<"/maker/requests">, "searchParams">) {
  const {
    accepted: acceptedId,
    declined: declinedId,
    live: justLive,
  } = await loadRequestsSearchParams(searchParams);

  const [
    requests,
    profile,
    setup,
    options,
    accepted,
    acceptedRequest,
    declined,
    alerts,
  ] = await Promise.all([
    listRequests(),
    getOwnerProfile(),
    getOnboarding(),
    getOrderOptions(),
    acceptedId ? getJob(acceptedId) : null,
    acceptedId ? getRequest(acceptedId) : null,
    declinedId ? getRequest(declinedId) : null,
    getNotificationSettings(),
  ]);
  const open = requests.filter((r) => r.state === "open");
  const readyOn = Object.fromEntries(
    await Promise.all(
      open.map(async (r) => [r.id, await getReadyOnOptions(r.id)] as const),
    ),
  );
  const showAccepted =
    accepted &&
    accepted.status !== "released" &&
    accepted.status !== "cancelled";

  // Read the clock at request time, not in a prerender
  await io();
  return (
    <div className="flex flex-col gap-4">
      {justLive && profile.acceptingJobs && (
        <LiveBanner profile={profile} materials={options.materials} />
      )}
      {profile.acceptingJobs && (
        <AlertsBar
          isWebAlertOn={alerts.canPushToWeb && alerts.alerts.newRequest.web}
        />
      )}
      {showAccepted && (
        <AcceptedBanner
          job={accepted}
          clearedOwners={acceptedRequest?.clearedOwners ?? 0}
          postalCode={profile.postalCode}
        />
      )}
      <RequestBoard
        // Remount when the URL's declined request changes, so the undo bar follows it
        key={declinedId ?? ""}
        requests={requests}
        acceptingJobs={profile.acceptingJobs}
        canGoLive={setup.canGoLive}
        declined={
          declined?.state === "declined"
            ? { id: declined.id, title: declined.title }
            : undefined
        }
        readyOn={readyOn}
        postalCode={profile.postalCode}
        ownerArea={profile.area}
        prices={profile.prices}
        now={Date.now()}
      />
    </div>
  );
}

/** Shown once, right after setup turns on Accept new requests. */
function LiveBanner({
  profile,
  materials: all,
}: {
  profile: OwnerProfile;
  materials: Material[];
}) {
  const [w, d, h] = profile.buildVolumeMm;
  const materials = new Intl.ListFormat("en-GB", {
    type: "disjunction",
  }).format(
    profile.stock
      .filter((s) => s.colours.length > 0)
      .map((s) => all.find((m) => m.id === s.material)?.name ?? s.material),
  );
  return (
    <Alert status="success">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>You're accepting requests</Alert.Title>
        <Alert.Description>
          Customers near {profile.area} can now pick you when every model fits{" "}
          <span className="font-mono tabular-nums">
            {w} × {d} × {h} mm
          </span>{" "}
          and uses {materials} in the colours you stock. Each request waits{" "}
          <span className="font-mono tabular-nums">24</span> hours, and the
          first Maker to accept gets it.
        </Alert.Description>
      </Alert.Content>
      <NextLink
        href="/maker/requests"
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Dismiss
      </NextLink>
    </Alert>
  );
}
