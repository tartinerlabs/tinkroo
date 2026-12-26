import { buttonVariants, Card, ProgressBar, Skeleton } from "@heroui/react";
import { BrowserAlerts } from "@web/components/settings/browser-alerts";
import { SettingsGroup } from "@web/components/settings/settings-group";
import {
  getOnboarding,
  getOwnerProfile,
  getPrinterModels,
  getPrinterPhotos,
} from "@web/lib/data/maker/setup";
import { getOrderOptions } from "@web/lib/data/order-options";
import type {
  Material,
  OwnerOnboarding,
  OwnerProfile,
} from "@web/lib/data/types";
import { formatSgd } from "@web/lib/format";
import { canPushToWeb } from "@web/lib/push";
import { Check, Clock, MapPin, Package } from "lucide-react";
import type { Metadata, Route } from "next";
import NextLink from "next/link";
import { type ReactNode, Suspense } from "react";
import { PayoutsStep } from "../components/payouts";
import { PrintersList } from "../components/printers-list";
import { FilamentForm } from "./components/filament-form";
import { GoLiveCard } from "./components/go-live-card";
import { PickupForm } from "./components/pickup-form";
import { PricesForm } from "./components/prices-form";
import { PrinterForm } from "./components/printer-form";
import { ProfileForm } from "./components/profile-form";
import {
  loadOnboardingSearchParams,
  SETUP_STEPS,
  serializeOnboarding,
} from "./search-params";

export const metadata: Metadata = { title: "Print for people near you" };

type SetupStep = (typeof SETUP_STEPS)[number];

const STEP_COPY: Record<
  SetupStep,
  { title: string; help: string; active: string; cta: string }
> = {
  profile: {
    title: "About you",
    help: "Your name, experience and hours.",
    active:
      "Customers see your name, experience and hours. Your business details and phone stay with Tinkroo.",
    cta: "Add your details",
  },
  printers: {
    title: "Your printers",
    help: "Each printer's size and a photo of it. We use the size to send you only models that fit.",
    active:
      "Add every printer you'll use, with a photo of each. A request comes to you if it fits any one of them.",
    cta: "Add printers",
  },
  filament: {
    title: "Filament in stock",
    help: "Materials and colours you have on the shelf now.",
    active:
      "You'll only get requests for materials and colours you have now. Update this when a spool runs out.",
    cta: "Add filament",
  },
  pickup: {
    title: "Pickup area",
    help: "Where customers collect from you.",
    active:
      "Customers collect from you in person. We use this to sort you by distance.",
    cta: "Add pickup area",
  },
  prices: {
    title: "Your prices",
    help: "Your guide when you price an order. Customers only see the one total you give.",
    active:
      "Your guide when you price an order. Customers don't see these rates, only the one total you give when you accept. Change them any time in Profile.",
    cta: "Add prices",
  },
  payouts: {
    title: "Get paid",
    help: "Your bank account and ID, so we can pay you for each order.",
    active:
      "Stripe, our payments partner, checks who you are and pays your earnings into your bank account. Tinkroo never sees your bank details.",
    cta: "Set up payouts",
  },
};

type Props = Pick<PageProps<"/maker/onboarding">, "searchParams">;

export default function OnboardingPage({
  searchParams,
}: PageProps<"/maker/onboarding">) {
  return (
    <Suspense fallback={<OnboardingSkeleton />}>
      <Onboarding searchParams={searchParams} />
    </Suspense>
  );
}

async function Onboarding({ searchParams }: Props) {
  const {
    step: stepParam,
    printer: printerParam,
    from,
    payoutsError,
  } = await loadOnboardingSearchParams(searchParams);
  const step = stepParam === "printer" ? "printers" : stepParam;
  const fromProfile = from === "profile";
  const [state, profile, options, printerModels] = await Promise.all([
    getOnboarding(),
    getOwnerProfile(),
    getOrderOptions(),
    getPrinterModels(),
  ]);

  const active = SETUP_STEPS.find((s) => s === step);

  /** After saving a step, go to the next one still to do, or back to the overview. */
  const nextHref = (current: SetupStep): Route => {
    const next = SETUP_STEPS.find((s) => s !== current && !state[s]);
    return next
      ? serializeOnboarding("/maker/onboarding", { step: next })
      : "/maker/onboarding";
  };
  const cancelHref = fromProfile ? "/maker/profile" : "/maker/onboarding";

  const editing =
    printerParam === "new" || profile.printers.length === 0
      ? "new"
      : profile.printers.find((p) => p.id === printerParam);
  // The full photos only for the printer being edited
  const savedPhotos =
    editing && editing !== "new"
      ? ((await getPrinterPhotos(editing.id)) ?? undefined)
      : undefined;
  const printersHref = fromProfile
    ? "/maker/profile"
    : serializeOnboarding("/maker/onboarding", { step: "printers" });

  const forms: Record<SetupStep, ReactNode> = {
    profile: (
      <ProfileForm
        profile={profile.profile}
        next={fromProfile ? "/maker/profile" : nextHref("profile")}
        cancelHref={cancelHref}
      />
    ),
    printers: editing ? (
      <PrinterForm
        // A fresh form for each printer
        key={editing === "new" ? "new" : editing.id}
        printer={editing === "new" ? undefined : editing}
        savedPhotos={savedPhotos}
        models={printerModels}
        next={printersHref}
        cancelHref={profile.printers.length > 0 ? printersHref : cancelHref}
      />
    ) : (
      <div className="flex flex-col gap-6">
        <PrintersList printers={profile.printers} />
        <div>
          <NextLink
            href={nextHref("printers")}
            className={buttonVariants({ variant: "primary" })}
          >
            Done
          </NextLink>
        </div>
      </div>
    ),
    filament: (
      <FilamentForm
        materials={options.materials}
        stock={profile.stock}
        palette={options.palette}
        next={nextHref("filament")}
      />
    ),
    pickup: (
      <PickupForm
        postalCode={profile.postalCode}
        savedPostalCode={profile.savedPostalCode}
        area={state.pickup ? profile.area : ""}
        areas={options.areas}
        next={nextHref("pickup")}
      />
    ),
    prices: (
      <PricesForm
        materials={profile.stock
          .filter((s) => s.colours.length > 0)
          .map((s) => ({
            id: s.material,
            name:
              options.materials.find((m) => m.id === s.material)?.name ??
              s.material,
          }))}
        prices={profile.prices}
        next={nextHref("prices")}
      />
    ),
    payouts: <PayoutsStep state={state} error={payoutsError ?? undefined} />,
  };

  /** The first step still to do: its card gets the primary button. */
  const nextStep = SETUP_STEPS.find((s) => !state[s]);
  const progress = (
    <ProgressBar
      aria-label="Setup progress"
      value={state.doneCount}
      maxValue={SETUP_STEPS.length}
      valueLabel={`${state.doneCount} of ${SETUP_STEPS.length} done`}
    >
      <ProgressBar.Track>
        <ProgressBar.Fill />
      </ProgressBar.Track>
    </ProgressBar>
  );
  const goLive = (
    <div className="flex flex-col gap-8">
      <GoLiveCard
        canGoLive={state.canGoLive}
        acceptingJobs={state.acceptingJobs}
        area={profile.area}
      />
      {/* How they'll hear about requests, once they're about to go live */}
      {canPushToWeb() && (state.canGoLive || active === "prices") ? (
        <SettingsGroup
          title="See new requests sooner"
          note="Each request expires after 24 hours. Change your alerts any time in Settings."
        >
          <BrowserAlerts />
        </SettingsGroup>
      ) : null}
    </div>
  );

  if (!active)
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
        <Intro />
        <section aria-labelledby="setup-h" className="flex flex-col gap-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="setup-h" className="font-semibold text-lg">
                Set up six things
              </h2>
              <span className="text-muted text-sm">
                About <span className="font-mono tabular-nums">10</span> minutes
                · <DoneCount state={state} />
              </span>
            </div>
            {progress}
          </div>
          <Card>
            <Card.Content>
              <ul className="flex flex-col divide-y divide-separator">
                {SETUP_STEPS.map((s, i) => (
                  <li key={s} className="py-4 first:pt-0 last:pb-0">
                    <StepRow
                      step={s}
                      n={i + 1}
                      done={state[s]}
                      isNext={s === nextStep}
                      summary={summary(s, profile, options.materials)}
                      todo={todo(s, profile, state)}
                    />
                  </li>
                ))}
              </ul>
            </Card.Content>
          </Card>
          {goLive}
        </section>
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <header className="mb-2 flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h1 id="setup-h" className="font-semibold text-2xl">
            Set up six things
          </h1>
          <span className="text-muted text-sm">
            <DoneCount state={state} />
          </span>
        </div>
        {progress}
      </header>

      {SETUP_STEPS.map((s, i) =>
        s === active ? (
          <Card key={s} role="region" aria-labelledby={`step-${s}-h`}>
            <Card.Header>
              <Card.Title id={`step-${s}-h`}>
                {i + 1}. {STEP_COPY[s].title}
              </Card.Title>
              <Card.Description>{STEP_COPY[s].active}</Card.Description>
            </Card.Header>
            <Card.Content>{forms[s]}</Card.Content>
          </Card>
        ) : (
          <Card key={s}>
            <Card.Content>
              <StepRow
                step={s}
                n={i + 1}
                done={state[s]}
                summary={summary(s, profile, options.materials)}
                todo={todo(s, profile, state)}
              />
            </Card.Content>
          </Card>
        ),
      )}

      <div className="mt-2">{goLive}</div>
    </div>
  );
}

function Intro() {
  const points = [
    {
      icon: Package,
      title: "Only requests you can print",
      text: (
        <>
          Every model fits one of your printers, in a material and colour you
          stock.
        </>
      ),
    },
    {
      icon: Clock,
      title: "You decide",
      text: (
        <>
          Each request goes to up to{" "}
          <span className="font-mono tabular-nums">3</span> Makers and waits{" "}
          <span className="font-mono tabular-nums">24</span> hours. The first to
          accept gets it.
        </>
      ),
    },
    {
      icon: MapPin,
      title: "Collected from you",
      text: (
        <>
          Customers collect with a{" "}
          <span className="font-mono tabular-nums">4</span>-digit code. They see
          your area, then your postal code after you accept. Never your street
          or unit.
        </>
      ),
    },
  ];
  return (
    <section aria-labelledby="intro-h" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="intro-h" className="font-semibold text-2xl">
          Print for people near you
        </h1>
        <p className="text-muted text-sm">
          Makers are people near you with a 3D printer. You print, they collect.
        </p>
      </header>
      <ul className="grid gap-6 md:grid-cols-3">
        {points.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex flex-col gap-2">
            <Icon aria-hidden="true" className="size-5 text-muted" />
            <span className="font-medium">{title}</span>
            <span className="text-muted text-sm">{text}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted text-sm">
        You stay a customer too. Your Saved, Cart and Orders in the app don't
        change, and you're never offered as a Maker for your own requests.
      </p>
    </section>
  );
}

function DoneCount({ state }: { state: OwnerOnboarding }) {
  return (
    <>
      <span className="font-mono tabular-nums">{state.doneCount}</span> of{" "}
      <span className="font-mono tabular-nums">{SETUP_STEPS.length}</span> done
    </>
  );
}

function StepBadge({
  state,
  n,
}: {
  state: "done" | "active" | "todo";
  n: number;
}) {
  if (state === "done")
    return (
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-soft-foreground"
      >
        <Check className="size-4" />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={
        state === "active"
          ? "flex size-8 shrink-0 items-center justify-center rounded-full bg-accent font-medium text-accent-foreground text-sm tabular-nums"
          : "flex size-8 shrink-0 items-center justify-center rounded-full bg-default font-medium text-default-foreground text-sm tabular-nums"
      }
    >
      {n}
    </span>
  );
}

/** One setup step: what it is, where it stands, and the way in. */
function StepRow({
  step,
  n,
  done,
  isNext = false,
  summary,
  todo,
}: {
  step: SetupStep;
  n: number;
  done: boolean;
  /** The first step still to do gets the primary button. */
  isNext?: boolean;
  summary: string;
  /** Shown instead of "Not set up" when the step is started but not done. */
  todo?: string;
}) {
  const copy = STEP_COPY[step];
  const href = serializeOnboarding("/maker/onboarding", { step });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <StepBadge state={done ? "done" : isNext ? "active" : "todo"} n={n} />
      <div className="min-w-0 flex-1">
        <h3 className="font-medium">{copy.title}</h3>
        <p className="text-muted text-sm">
          {done ? summary : (todo ?? `Not set up. ${copy.help}`)}
        </p>
      </div>
      {done ? (
        <NextLink
          href={href}
          aria-label={`Edit ${copy.title.toLowerCase()}`}
          className={buttonVariants({ variant: "ghost" })}
        >
          Edit
        </NextLink>
      ) : (
        <NextLink
          href={href}
          className={buttonVariants({
            variant: isNext ? "primary" : "outline",
          })}
        >
          {copy.cta}
        </NextLink>
      )}
    </div>
  );
}

function summary(
  step: SetupStep,
  profile: OwnerProfile,
  materials: Material[],
) {
  if (step === "profile") {
    const p = profile.profile;
    if (!p) return "";
    return [
      p.displayName,
      p.kind === "business" ? "Registered business" : "Individual",
      p.yearsExperience !== undefined &&
        `${p.yearsExperience} ${p.yearsExperience === 1 ? "year" : "years"} printing`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (step === "printers")
    return profile.printers
      .map(
        (p) =>
          p.nickname ||
          (p.brand === "Other" ? p.model : `${p.brand} ${p.model}`),
      )
      .join(" · ");
  if (step === "filament")
    return profile.stock
      .filter((s) => s.colours.length > 0)
      .map((s) => {
        const name =
          materials.find((m) => m.id === s.material)?.name ?? s.material;
        const n = s.colours.length;
        return `${name} (${n} ${n === 1 ? "colour" : "colours"})`;
      })
      .join(" · ");
  if (step === "pickup") return `${profile.area} · ${profile.postalCode}`;
  if (step === "payouts")
    return "Payouts on. Earnings go to your bank account.";
  const prices = profile.prices;
  if (!prices) return "";
  return [
    `Min ${formatSgd(prices.minOrderCents)}`,
    `Setup ${formatSgd(prices.setupFeeCents)}`,
    ...Object.entries(prices.perGramCents).map(
      ([id, cents = 0]) =>
        `${materials.find((m) => m.id === id)?.name ?? id} ${formatSgd(cents)}/g`,
    ),
  ].join(" · ");
}

/** What's left on a step that's started but not done, if anything. */
function todo(step: SetupStep, profile: OwnerProfile, state: OwnerOnboarding) {
  if (step === "printers") return photosNeeded(profile);
  if (step === "payouts" && state.payoutsStarted)
    return state.payoutsActionNeeded
      ? "Stripe needs a few more details from you."
      : "Stripe is checking your details. This usually takes a few minutes.";
  return undefined;
}

/** Printers added without a photo, if any. */
function photosNeeded(profile: OwnerProfile) {
  const missing = profile.printers.filter((p) => !p.photos?.printer);
  if (missing.length === 0) return undefined;
  const names = missing
    .map(
      (p) =>
        p.nickname || (p.brand === "Other" ? p.model : `${p.brand} ${p.model}`),
    )
    .join(", ");
  return `Add a photo of each printer. Still needed: ${names}.`;
}

function OnboardingSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <Skeleton className="h-9 w-72 rounded-lg" />
      <Skeleton className="h-1.5 w-full rounded-full" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Card key={i} className="flex-row items-center gap-4">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40 rounded-lg" />
            <Skeleton className="h-4 w-64 max-w-full rounded-lg" />
          </div>
          <Skeleton className="h-11 w-32 rounded-xl" />
        </Card>
      ))}
    </div>
  );
}
