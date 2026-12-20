"use client";

import {
  Alert,
  Avatar,
  Button,
  Card,
  Checkbox,
  Description,
  Disclosure,
  FieldError,
  Input,
  Label,
  Modal,
  Skeleton,
  TextField,
  toast,
} from "@heroui/react";
import {
  areaForPostalCodeAction,
  chooseMakersAgainAction,
  nearbyMakersAction,
  sendRequestAction,
} from "@web/lib/actions";
import type { Maker, MaterialId, NearbyMakers } from "@web/lib/data/types";
import { formatDimensions } from "@web/lib/format";
import { MapPin } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  Suspense,
  use,
  useEffect,
  useState,
  useTransition,
} from "react";
import { serializeOrder } from "../orders/[id]/search-params";
import { toRequestLines, useCustomerStore } from "./customer-store";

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

const monthYear = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", {
    month: "short",
    year: "numeric",
    timeZone: "Asia/Singapore",
  }).format(new Date(iso));

/** Choosing makers for the cart (up to 3) or again for an order (up to 5). */
export type PickerMode =
  | { kind: "cart" }
  | { kind: "order"; orderId: string; askedBefore: string[] };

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
      const area = await areaForPostalCodeAction(code);
      if (!area) {
        setError("We don't have Makers around this postal code yet.");
        return;
      }
      setPickup({ postalCode: code, area });
      onDone();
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
  const { cart, pickup } = useCustomerStore();
  const postalCode = pickup?.postalCode ?? "";
  const [makers, setMakers] = useState<Promise<NearbyMakers | null>>();
  const orderId = mode.kind === "order" ? mode.orderId : undefined;

  // Read once per visit and postal code: the cart can't change on this page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the cart is read once
  useEffect(() => {
    setMakers(
      nearbyMakersAction(
        orderId
          ? { orderId, postalCode }
          : { lines: toRequestLines(cart), postalCode },
      ),
    );
  }, [orderId, postalCode]);

  if (!makers) return <Skeleton className="h-64 rounded-2xl" />;
  return <MakerResults mode={mode} makers={makers} />;
}

function MakerResults({
  mode,
  makers,
}: {
  mode: PickerMode;
  makers: Promise<NearbyMakers | null>;
}) {
  return <MakerList mode={mode} makers={use(makers)} />;
}

function MakerList({
  mode,
  makers,
}: {
  mode: PickerMode;
  makers: NearbyMakers | null;
}) {
  const router = useRouter();
  const { cart, clearCart, pickup } = useCustomerStore();
  const postalCode = pickup?.postalCode ?? "";
  const [chosen, setChosen] = useState<string[]>([]);
  const [profile, setProfile] = useState<Maker>();
  const [error, setError] = useState<string>();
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

  const toggle = (id: string, on: boolean) =>
    setChosen((current) =>
      on
        ? current.length >= max || current.includes(id)
          ? current
          : [...current, id]
        : current.filter((c) => c !== id),
    );

  const send = () => {
    setError(undefined);
    startTransition(async () => {
      if (mode.kind === "order") {
        const result = await chooseMakersAgainAction(
          mode.orderId,
          chosen,
          postalCode,
        );
        // On success the action goes to the order
        if (!result.ok) setError(result.error);
        return;
      }
      const result = await sendRequestAction(
        toRequestLines(cart),
        chosen,
        postalCode,
      );
      if (!result.ok) {
        setError(result.error);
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
        {makers.eligible.length === 0 ? (
          <Alert>
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>No Makers near you can print this yet</Alert.Title>
              <Alert.Description>
                Try a different material or colour, or a smaller model.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : (
          <Card className="p-0">
            <ul
              aria-label="Makers who can print this"
              className="flex flex-col divide-y divide-separator"
            >
              {makers.eligible.map((maker) => {
                const isSelected = chosen.includes(maker.id);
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
