"use client";

import {
  Alert,
  Avatar,
  Button,
  buttonVariants,
  Card,
  Checkbox,
  Description,
  Disclosure,
  FieldError,
  Input,
  Label,
  Modal,
  Skeleton,
  Spinner,
  TextField,
  toast,
} from "@heroui/react";
import { Segment } from "@heroui-pro/react";
import { isRedirect } from "@web/components/is-redirect";
import {
  areaForPostalCodeAction,
  chooseMakersAgainAction,
  nearbyMakersAction,
  sendRequestAction,
} from "@web/lib/actions";
import { SERVICE_FEE_CENTS } from "@web/lib/data/mock-store";
import type {
  Maker,
  MaterialId,
  NearbyMakers,
  PriceEstimate,
} from "@web/lib/data/types";
import { formatDimensions, formatSgd } from "@web/lib/format";
import { MapPin } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  Suspense,
  use,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { serializeOrder } from "../orders/[id]/search-params";
import { type CartLine, useCustomerStore } from "./customer-store";
import { toRequestLines } from "./request-lines";

const MATERIAL_NAME: Record<MaterialId, string> = {
  pla: "PLA",
  petg: "PETG",
  tpu: "TPU",
  abs: "ABS",
  asa: "ASA",
  "pa-cf": "PA-CF",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Whole km, so it can't pinpoint a home: "3 km". */
const aboutKm = (km: number) => `${Math.max(1, Math.round(km))} km`;

/** "About S$ 36–50": an estimate's range in whole dollars. */
const aboutRange = (e: PriceEstimate) =>
  `About S$ ${Math.floor(e.lowCents / 100)}–${Math.ceil(e.highCents / 100)}`;

/** Measuring a file takes up to a minute or two; ask again this often, this many times. */
const MEASURE_POLL_MS = 3000;

const monthYear = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Singapore",
  }).format(new Date(iso));

/** Choosing makers for the cart (up to 3) or again for an order (up to 5). */
export type PickerMode =
  | { kind: "cart" }
  | {
      kind: "order";
      orderId: string;
      askedBefore: string[];
      /** Puts the order's models back in the cart, for when no Maker is left. */
      putBack: ReactNode;
    };

/**
 * Asks for the pickup postal code once, then lists the Makers who can print
 * every line, nearest first. Mirrors the app's "Choose makers" screen.
 */
export function MakerPicker({ mode }: { mode: PickerMode }) {
  const { isLoaded, cart, pickup } = useCustomerStore();
  const [changingPostal, setChangingPostal] = useState(false);

  if (!isLoaded) return <Skeleton className="h-64 rounded-2xl" />;

  if (mode.kind === "cart" && cart.length === 0) {
    return (
      <Alert>
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Your cart is empty</Alert.Title>
          <Alert.Description>
            Add models from Saved first, then choose Makers.
          </Alert.Description>
        </Alert.Content>
        <Link
          href="/dashboard/saved"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Go to Saved
        </Link>
      </Alert>
    );
  }

  if (mode.kind === "cart" && cart.some((l) => !l.file)) {
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Add your model files first</Alert.Title>
          <Alert.Description>
            Makers need the file for every model in your cart.
          </Alert.Description>
        </Alert.Content>
        <Link
          href="/dashboard/cart"
          className={buttonVariants({ variant: "secondary", size: "sm" })}
        >
          Back to cart
        </Link>
      </Alert>
    );
  }

  if (!pickup || changingPostal) {
    return <PostalCodeCard onDone={() => setChangingPostal(false)} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <MapPin className="size-4 text-muted" />
        <span>
          Picking up near{" "}
          <span className="font-mono tabular-nums">{pickup.postalCode}</span>,{" "}
          {pickup.area}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => setChangingPostal(true)}
        >
          Change
        </Button>
      </p>
      <MakersError>
        <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
          <MakerChoices mode={mode} />
        </Suspense>
      </MakersError>
    </div>
  );
}

/** If finding Makers fails, say so here with a retry, rather than replacing the page. */
const MakersError = catchError((_props: object, { retry }: ErrorInfo) => (
  <Alert status="danger">
    <Alert.Indicator />
    <Alert.Content>
      <Alert.Title>Couldn't find Makers</Alert.Title>
      <Alert.Description>
        Check your connection and try again.
      </Alert.Description>
    </Alert.Content>
    <Button variant="secondary" size="sm" onPress={() => retry()}>
      Try again
    </Button>
  </Alert>
));

/** The pickup postal code, asked the first time. Makers see only the area until they accept. */
function PostalCodeCard({ onDone }: { onDone: () => void }) {
  const { pickup, setPickup } = useCustomerStore();
  const [postalCode, setPostalCode] = useState(pickup?.postalCode ?? "");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = postalCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError("Enter a 6-digit Singapore postal code.");
      return;
    }
    startTransition(async () => {
      try {
        const area = await areaForPostalCodeAction(code);
        if (!area) {
          setError(
            "We don't have Makers around this postal code yet. Try another one nearby.",
          );
          return;
        }
        setPickup({ postalCode: code, area });
        onDone();
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError(
          "Couldn't check this postal code. Check your connection and try again.",
        );
      }
    });
  };

  return (
    <Card className="max-w-lg">
      <form onSubmit={submit} className="contents">
        <Card.Header>
          <Card.Title render={(p) => <h2 {...p} />}>
            Where will you pick up?
          </Card.Title>
          <Card.Description>
            We use it to find Makers near you. They only see your area until one
            accepts.
          </Card.Description>
        </Card.Header>
        <Card.Content>
          <TextField
            value={postalCode}
            onChange={(v) => {
              setPostalCode(v.replace(/\D/g, "").slice(0, 6));
              setError(undefined);
            }}
            isInvalid={Boolean(error)}
            isRequired
            autoFocus
          >
            <Label>Postal code</Label>
            <Input
              inputMode="numeric"
              autoComplete="postal-code"
              className="font-mono tabular-nums"
            />
            <Description>Singapore, 6 digits</Description>
            <FieldError>{error}</FieldError>
          </TextField>
        </Card.Content>
        <Card.Footer>
          <Button type="submit" isPending={isPending}>
            Find Makers
          </Button>
        </Card.Footer>
      </form>
    </Card>
  );
}

function MakerChoices({ mode }: { mode: PickerMode }) {
  const router = useRouter();
  const { cart, pickup } = useCustomerStore();
  const postalCode = pickup?.postalCode ?? "";
  const [makers, setMakers] = useState<Promise<NearbyMakers | null>>();
  // Refetches keep the list on screen, so ticks and the sort stay as they were.
  const [, startTransition] = useTransition();
  const polls = useRef(0);
  const orderId = mode.kind === "order" ? mode.orderId : undefined;
  const fetchMakers = () =>
    nearbyMakersAction(
      orderId
        ? { orderId, postalCode }
        : { lines: toRequestLines(cart), postalCode },
    );

  // Read once per visit and postal code: the cart can't change on this page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cart is read once
  useEffect(() => {
    polls.current = 0;
    setMakers(fetchMakers());
  }, [orderId, postalCode]);

  // While a file is still being measured, ask again until the estimates are in.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs per result
  useEffect(() => {
    if (!makers) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    makers
      .then((result) => {
        if (!active) return;
        if (result?.estimateState === "measuring") {
          polls.current += 1;
          timer = setTimeout(
            () => startTransition(() => setMakers(fetchMakers())),
            MEASURE_POLL_MS,
          );
        } else if (polls.current > 0) {
          // The cart's own measurements are done too: load them for "How estimates work"
          polls.current = 0;
          router.refresh();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [makers]);

  // The list on screen stays if this fails.
  const reload = async () => {
    const next = fetchMakers();
    const result = await next;
    startTransition(() => setMakers(next));
    return result;
  };

  if (!makers) return <Skeleton className="h-64 rounded-2xl" />;
  return <MakerResults mode={mode} makers={makers} reload={reload} />;
}

function MakerResults({
  mode,
  makers,
  reload,
}: {
  mode: PickerMode;
  makers: Promise<NearbyMakers | null>;
  reload: () => Promise<NearbyMakers | null>;
}) {
  return <MakerList mode={mode} makers={use(makers)} reload={reload} />;
}

function MakerList({
  mode,
  makers,
  reload,
}: {
  mode: PickerMode;
  makers: NearbyMakers | null;
  reload: () => Promise<NearbyMakers | null>;
}) {
  const router = useRouter();
  const { cart, clearCart, pickup } = useCustomerStore();
  const postalCode = pickup?.postalCode ?? "";
  const [chosen, setChosen] = useState<string[]>([]);
  const [profile, setProfile] = useState<Maker>();
  const [sort, setSort] = useState<"nearest" | "price">("nearest");
  const [isExplaining, setIsExplaining] = useState(false);
  const [error, setError] = useState<string>();
  /** The connection dropped while sending, so it may have gone out. */
  const [isUnsure, setIsUnsure] = useState(false);
  const [isPending, startTransition] = useTransition();
  const max = mode.kind === "order" ? 5 : 3;

  if (!makers) {
    return (
      <Alert status="danger">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>This order isn't available</Alert.Title>
          <Alert.Description>It may have been cancelled.</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }

  // Without estimateState (an older server), the list looks as it did before estimates.
  const estimateState = makers.estimateState;
  const estimates = makers.estimates ?? {};
  const byPrice = estimateState === "ready" && sort === "price";
  const eligible = byPrice
    ? // Stable, so Makers with the same estimate, and those without one, stay nearest first
      [...makers.eligible].sort(
        (a, b) =>
          (estimates[a.id]?.cents ?? Number.POSITIVE_INFINITY) -
          (estimates[b.id]?.cents ?? Number.POSITIVE_INFINITY),
      )
    : makers.eligible;
  const unmeasured =
    mode.kind === "cart"
      ? cart.find((l) => l.measure?.state === "failed")?.model.name
      : undefined;
  const named =
    chosen.length === 1 && estimates[chosen[0]]
      ? makers.eligible.find((m) => m.id === chosen[0])
      : undefined;

  const toggle = (id: string, on: boolean) =>
    setChosen((current) =>
      on
        ? current.length >= max || current.includes(id)
          ? current
          : [...current, id]
        : current.filter((c) => c !== id),
    );

  /** A Maker may have become unavailable, so show who can print it now. */
  const sendFailed = async (message: string) => {
    setError(message);
    const latest = await reload().catch(() => undefined);
    if (latest)
      setChosen((current) =>
        current.filter((id) => latest.eligible.some((m) => m.id === id)),
      );
  };

  const send = () => {
    setError(undefined);
    setIsUnsure(false);
    startTransition(async () => {
      if (mode.kind === "order") {
        try {
          const result = await chooseMakersAgainAction(
            mode.orderId,
            chosen,
            postalCode,
          );
          // On success the action goes to the order
          if (!result.ok) await sendFailed(result.error);
        } catch (e) {
          if (isRedirect(e)) throw e;
          setIsUnsure(true);
        }
        return;
      }
      let result: Awaited<ReturnType<typeof sendRequestAction>>;
      try {
        result = await sendRequestAction(
          toRequestLines(cart),
          chosen,
          postalCode,
        );
      } catch (e) {
        if (isRedirect(e)) throw e;
        setIsUnsure(true);
        return;
      }
      if (!result.ok) {
        await sendFailed(result.error);
        return;
      }
      clearCart();
      toast.success("Request sent");
      router.push(
        serializeOrder(
          `/dashboard/orders/${encodeURIComponent(result.data.id)}`,
          {
            sent: true,
          },
        ),
      );
    });
  };

  return (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
        {mode.kind === "order" && mode.askedBefore.length > 0 ? (
          <p className="text-sm text-muted">
            Makers you asked before aren't shown: {mode.askedBefore.join(", ")}.
          </p>
        ) : null}
        {estimateState === "unavailable" && makers.eligible.length > 0 ? (
          <Alert>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                We couldn’t measure {unmeasured ?? "one of your files"}, so
                Makers will price your order when they accept. You can still
                send the request.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
        {estimateState === "ready" && makers.eligible.length > 1 ? (
          <Segment
            aria-label="Sort Makers"
            size="sm"
            selectedKey={sort}
            onSelectionChange={(key) =>
              setSort(key === "price" ? "price" : "nearest")
            }
            className="self-start"
          >
            <Segment.Item id="nearest">Nearest</Segment.Item>
            <Segment.Item id="price">Lowest price</Segment.Item>
          </Segment>
        ) : null}
        {makers.onlyBeyondKm ? (
          <Alert>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>
                No Makers within {makers.onlyBeyondKm} km can print this
              </Alert.Title>
              <Alert.Description>
                There are Makers further away who can. To see them, change how
                far you’ll travel.
              </Alert.Description>
              {mode.kind === "order" ? (
                <div className="mt-2">{mode.putBack}</div>
              ) : null}
            </Alert.Content>
            <Link
              href="/dashboard/settings/ordering"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Change distance
            </Link>
          </Alert>
        ) : makers.eligible.length === 0 ? (
          <Alert>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>No Makers near you can print this yet</Alert.Title>
              <Alert.Description>
                {mode.kind === "order"
                  ? "Put the models back in your cart to try a different material or colour."
                  : "Try a different material or colour, or a smaller model."}
              </Alert.Description>
              {mode.kind === "order" ? (
                <div className="mt-2">{mode.putBack}</div>
              ) : null}
            </Alert.Content>
            {mode.kind === "cart" ? (
              <Link
                href="/dashboard/cart"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Edit cart
              </Link>
            ) : null}
          </Alert>
        ) : (
          <Card className="p-0">
            <ul
              aria-label={
                byPrice
                  ? "Makers who can print this, lowest estimate first"
                  : "Makers who can print this, nearest first"
              }
              className="flex flex-col divide-y divide-separator"
            >
              {eligible.map((maker) => {
                const isSelected = chosen.includes(maker.id);
                const estimate = estimates[maker.id];
                return (
                  <li key={maker.id} className="flex items-center gap-2 p-4">
                    <Checkbox
                      isSelected={isSelected}
                      isDisabled={!isSelected && chosen.length >= max}
                      onChange={(on) => toggle(maker.id, on)}
                      className="min-w-0 grow"
                    >
                      <Checkbox.Content className="w-full items-center gap-4">
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        <Avatar size="md">
                          <Avatar.Fallback>{maker.initials}</Avatar.Fallback>
                        </Avatar>
                        {/* On phones the price goes under the description, to leave room for the name */}
                        <span className="flex min-w-0 grow flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
                          <span className="flex min-w-0 flex-col">
                            <Label className="font-medium">
                              {maker.displayName}
                            </Label>
                            <Description>
                              {maker.area}, about{" "}
                              <span className="tabular-nums">
                                {aboutKm(maker.distanceKm)}
                              </span>{" "}
                              away · {maker.printer || "Printer not listed"} ·{" "}
                              <span className="tabular-nums">
                                {plural(maker.printsDone, "print")}
                              </span>
                            </Description>
                          </span>
                          {estimateState === "ready" && estimate ? (
                            <span className="flex shrink-0 items-baseline gap-1 sm:ml-auto sm:flex-col sm:items-end sm:gap-0">
                              <span className="font-semibold whitespace-nowrap tabular-nums">
                                {aboutRange(estimate)}
                              </span>
                              <span className="text-xs text-muted">
                                estimate
                              </span>
                            </span>
                          ) : estimateState === "measuring" ? (
                            <span className="flex shrink-0 items-center gap-2 text-sm text-muted sm:ml-auto">
                              <Spinner size="sm" color="current" />
                              Working out a price
                            </span>
                          ) : estimateState === "unavailable" ? (
                            <span className="shrink-0 text-sm text-muted sm:ml-auto">
                              Price when they accept
                            </span>
                          ) : null}
                        </span>
                      </Checkbox.Content>
                    </Checkbox>
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => setProfile(maker)}
                      aria-label={`View ${maker.displayName}'s profile`}
                    >
                      Profile
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        <p aria-live="polite" className="text-sm text-muted empty:hidden">
          {makers.eligible.length > 0 && chosen.length >= max
            ? `You've chosen ${max}, the most you can.`
            : null}
        </p>

        {makers.ineligible.length > 0 ? (
          <Disclosure>
            <Disclosure.Heading>
              <Disclosure.Trigger className="min-h-11 font-medium text-link">
                {plural(makers.ineligible.length, "more Maker")} can't print
                this
                <Disclosure.Indicator />
              </Disclosure.Trigger>
            </Disclosure.Heading>
            <Disclosure.Content>
              <Disclosure.Body>
                <ul className="flex flex-col gap-2 text-sm">
                  {makers.ineligible.map(({ maker, reason }) => (
                    <li key={maker.id}>
                      <span className="font-medium">{maker.displayName}</span>
                      <span className="text-muted"> · {reason}</span>
                    </li>
                  ))}
                </ul>
              </Disclosure.Body>
            </Disclosure.Content>
          </Disclosure>
        ) : null}
      </div>

      <Card aria-labelledby="send-h" className="lg:sticky lg:top-6">
        <Card.Header>
          <Card.Title id="send-h" aria-level={2}>
            How it works
          </Card.Title>
        </Card.Header>
        <Card.Content className="gap-2 text-sm text-default-soft-foreground">
          <p>
            Choose up to {max} Makers. Each has 24 hours to accept, and the
            first one who does prints your whole order.
          </p>
          <p>They see your area, not your address or name, until then.</p>
          {estimateState === "ready" || estimateState === "measuring" ? (
            <>
              <p>
                Estimates use each Maker’s own prices on the filament and
                printing time we measured from your files. The Maker confirms
                the total before you pay.
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                onPress={() => setIsExplaining(true)}
              >
                How estimates work
              </Button>
            </>
          ) : null}
        </Card.Content>
        <Card.Footer className="flex-col gap-4">
          <div aria-live="polite" className="w-full empty:hidden">
            {error ? (
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{error}</Alert.Title>
                </Alert.Content>
              </Alert>
            ) : isUnsure ? (
              <Alert status="warning">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>
                    We're not sure your request was sent. Check Orders before
                    you try again.
                  </Alert.Title>
                  <Link
                    href="/dashboard/orders"
                    className={`mt-2 ${buttonVariants({ variant: "secondary", size: "sm" })}`}
                  >
                    Go to Orders
                  </Link>
                </Alert.Content>
              </Alert>
            ) : null}
          </div>
          <Button
            fullWidth
            isDisabled={chosen.length === 0}
            isPending={isPending}
            onPress={send}
          >
            {chosen.length === 0
              ? `Choose up to ${max} Makers`
              : `Send request to ${plural(chosen.length, "Maker")}`}
          </Button>
        </Card.Footer>
      </Card>

      {isExplaining ? (
        <EstimateExplainer
          lines={mode.kind === "cart" ? cart : undefined}
          maker={named}
          estimate={named ? estimates[named.id] : undefined}
          onClose={() => setIsExplaining(false)}
        />
      ) : null}

      {profile ? (
        <MakerProfileModal
          maker={profile}
          isSelected={chosen.includes(profile.id)}
          canSelect={chosen.includes(profile.id) || chosen.length < max}
          onToggle={(on) => toggle(profile.id, on)}
          onClose={() => setProfile(undefined)}
        />
      ) : null}
    </div>
  );
}

/** "about 15 hours", "about 1 hour", "about 40 minutes" */
const aboutDuration = (minutes: number) =>
  minutes < 60
    ? `about ${plural(Math.max(1, Math.round(minutes)), "minute")}`
    : `about ${plural(Math.round(minutes / 60), "hour")}`;

/**
 * "How estimates work": what we measured in the cart and how a Maker's prices
 * turn it into a range. Names the Maker when exactly one with an estimate is picked.
 */
function EstimateExplainer({
  lines,
  maker,
  estimate,
  onClose,
}: {
  /** The cart, when choosing for it; an order's lines aren't on this page. */
  lines?: CartLine[];
  maker?: Maker;
  estimate?: PriceEstimate;
  onClose: () => void;
}) {
  const measured = lines?.every((l) => l.measure?.state === "done")
    ? lines
    : undefined;
  let grams = 0;
  let minutes = 0;
  let pieces = 0;
  for (const l of measured ?? []) {
    if (l.measure?.state !== "done") continue;
    grams += l.measure.gramsEach * l.qty;
    minutes += l.measure.minutesEach * l.qty;
    pieces += l.qty;
  }
  const facts: [string, string][] = measured
    ? [
        [
          "Models",
          measured.length === pieces
            ? String(pieces)
            : `${measured.length}, with ${plural(pieces, "piece")}`,
        ],
        ["Filament", `about ${Math.round(grams)} g`],
        ["Printing time", aboutDuration(minutes)],
      ]
    : [];
  const who = maker && estimate ? maker.displayName : undefined;

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="sm" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>How estimates work</Modal.Heading>
            {who && estimate ? (
              <p className="text-sm text-muted tabular-nums">
                {aboutRange(estimate)} with {who}
              </p>
            ) : null}
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4 text-sm">
            {facts.length > 0 ? (
              <section className="flex flex-col gap-2">
                <p>We measured the models in your cart:</p>
                <dl className="flex flex-col">
                  {facts.map(([label, value]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-2 py-1"
                    >
                      <dt className="text-muted">{label}</dt>
                      <dd className="text-right tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : (
              <p>
                We measure the filament and printing time each model in your
                order needs.
              </p>
            )}
            <p>
              {who && estimate ? (
                <>
                  {who}’s prices turn that into about{" "}
                  <span className="tabular-nums">
                    {formatSgd(estimate.cents)}
                  </span>
                  .
                </>
              ) : (
                "Each Maker’s own prices turn that into their estimate."
              )}{" "}
              A print can take a little more or less than we measure, so we show
              a range around it.
            </p>
            <p>
              {who ?? "The Maker"} confirms the exact total when accepting. You
              pay only after you’ve seen it, plus Tinkroo’s{" "}
              <span className="tabular-nums">
                {formatSgd(SERVICE_FEE_CENTS)}
              </span>{" "}
              service fee.
            </p>
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close">Got it</Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** What customers see of a Maker: name, experience, hours, printers and stock. */
function MakerProfileModal({
  maker,
  isSelected,
  canSelect,
  onToggle,
  onClose,
}: {
  maker: Maker;
  isSelected: boolean;
  canSelect: boolean;
  onToggle: (on: boolean) => void;
  onClose: () => void;
}) {
  const rows: [string, string][] = [
    ["Area", `${maker.area}, about ${aboutKm(maker.distanceKm)} away`],
    ...(maker.yearsExperience !== undefined
      ? ([["Experience", plural(maker.yearsExperience, "year")]] as [
          string,
          string,
        ][])
      : []),
    ...(maker.hours ? ([["Hours", maker.hours]] as [string, string][]) : []),
    ["Prints on Tinkroo", String(maker.printsDone)],
    ["On Tinkroo since", monthYear(maker.makerSince)],
  ];

  return (
    <Modal.Backdrop isOpen onOpenChange={(open) => !open && onClose()}>
      <Modal.Container size="md" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header className="flex-row items-center gap-2">
            <Avatar size="lg">
              <Avatar.Fallback>{maker.initials}</Avatar.Fallback>
            </Avatar>
            <Modal.Heading>{maker.displayName}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-6 text-sm">
            <dl className="grid grid-cols-2 gap-y-2">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            {maker.printers.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h3 className="font-medium">Printers</h3>
                <ul className="flex flex-col gap-1">
                  {maker.printers.map((p) => (
                    <li
                      key={`${p.brand}-${p.model}`}
                      className="flex justify-between gap-2"
                    >
                      <span>
                        {p.brand} {p.model}
                      </span>
                      <span className="font-mono text-muted">
                        {formatDimensions(p.buildVolumeMm)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {maker.stock.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h3 className="font-medium">In stock</h3>
                <ul className="flex flex-col gap-2">
                  {maker.stock.map((s) => (
                    <li key={s.material} className="flex items-center gap-2">
                      <span className="w-14 shrink-0">
                        {MATERIAL_NAME[s.material]}
                      </span>
                      <span className="flex flex-wrap gap-2">
                        {s.colours.map((c) => (
                          <span
                            key={c.id}
                            title={c.name}
                            className="size-5 rounded-full border border-border"
                            style={{ backgroundColor: c.hex }}
                          >
                            <span className="sr-only">{c.name}</span>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </Modal.Body>
          <Modal.Footer>
            <Button slot="close" variant="tertiary">
              Close
            </Button>
            <Button
              variant={isSelected ? "secondary" : "primary"}
              isDisabled={!canSelect}
              onPress={() => {
                onToggle(!isSelected);
                onClose();
              }}
            >
              {isSelected ? "Remove from request" : "Choose this Maker"}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
