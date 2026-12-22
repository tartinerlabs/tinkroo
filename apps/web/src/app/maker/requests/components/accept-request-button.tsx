"use client";

import {
  Alert,
  Button,
  Description,
  Disclosure,
  FieldError,
  Label,
  Link,
  Modal,
  NumberField,
  TextArea,
  TextField,
  useOverlayState,
} from "@heroui/react";
import { RadioButtonGroup } from "@heroui-pro/react";
import { serializeOnboarding } from "@web/app/maker/onboarding/search-params";
import { ModelLink } from "@web/components/model-link";
import { acceptRequestAction } from "@web/lib/actions";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import type {
  MakerPrices,
  MaterialId,
  ReadyOnOption,
  Request,
} from "@web/lib/data/types";
import { formatDay, formatKm, formatMinutes, formatSgd } from "@web/lib/format";
import { Link as LinkIcon, MapPin, Users, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { serializeRequests } from "../search-params";
import { expiresIn, MATERIAL_NAME, plural, weekday } from "./request-format";

/** Outcomes the page shows by itself once it refreshes (the request turns into a cleared card). */
const CLEARED = new Set(["taken", "cancelled", "expired"]);

/** "S$ 36–50": an estimate's range in whole dollars, as the customer saw it. */
const rangeSgd = (e: { lowCents: number; highCents: number }) =>
  `S$ ${Math.floor(e.lowCents / 100)}–${Math.ceil(e.highCents / 100)}`;

/**
 * The Accept button and its confirm dialog. Accepting takes the whole order;
 * on success the Requests inbox shows the "Accepted and cleared" summary.
 */
export function AcceptRequestButton({
  request,
  readyOn,
  postalCode,
  ownerArea,
  prices,
  now,
  label,
  fullWidth,
}: {
  request: Request;
  readyOn: ReadyOnOption[];
  postalCode: string;
  ownerArea: string;
  /** The maker's saved rates, a guide for the total. Unset until setup's prices step. */
  prices?: MakerPrices;
  now: number;
  label: string;
  fullWidth?: boolean;
}) {
  const router = useRouter();
  const modal = useOverlayState();
  const suggested = readyOn.find((d) => d.suggested) ?? readyOn[0];
  const [day, setDay] = useState(suggested?.isoDate ?? "");
  const [total, setTotal] = useState<number>();
  const [totalError, setTotalError] = useState<string>();
  const totalPrefixId = useId();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const { models, pieces, estimate } = request;
  const linked = request.lines.some((l) => l.sourceUrl);
  // Totals only when every line has them; linked models have none.
  const known = request.lines.every(
    (l) => l.grams !== undefined && l.minutes !== undefined,
  );
  const totalCents =
    total !== undefined && !Number.isNaN(total) && total >= 0.01
      ? Math.round(total * 100)
      : undefined;
  const acceptLabel =
    totalCents !== undefined
      ? `Accept for ${formatSgd(totalCents)}`
      : models > 1
        ? `Accept all ${models} models`
        : "Accept order";
  // Above the range the customer saw, the note has to say what the extra is for
  const isOver =
    estimate !== undefined &&
    totalCents !== undefined &&
    totalCents > estimate.highCents;
  const needsNote = isOver && !note.trim();
  // This order's facts, to check against the rates
  const gramsBy = new Map<MaterialId, number>();
  for (const l of request.lines) {
    if (l.grams !== undefined)
      gramsBy.set(l.material, (gramsBy.get(l.material) ?? 0) + l.grams);
  }
  const longest = request.lines.every((l) => l.minutesEach !== undefined)
    ? Math.max(...request.lines.map((l) => l.minutesEach ?? 0))
    : undefined;
  const facts = [
    ...(known
      ? [...gramsBy].map(([m, g]) => `${MATERIAL_NAME[m]} ${g} g`)
      : []),
    known && request.minutes !== undefined
      ? `${formatMinutes(request.minutes)} in all`
      : undefined,
    longest !== undefined
      ? `longest print ${formatMinutes(longest)}`
      : undefined,
  ].filter(Boolean);

  const open = () => {
    setDay(suggested?.isoDate ?? "");
    setTotal(estimate ? estimate.cents / 100 : undefined);
    setTotalError(undefined);
    setNote("");
    setError(undefined);
    modal.open();
  };

  const accept = () => {
    // The field commits on blur or Enter, so check here rather than disabling Accept while typing
    if (totalCents === undefined) {
      setTotalError("Enter your total for this order.");
      return;
    }
    setTotalError(undefined);
    setError(undefined);
    startTransition(async () => {
      const result = await acceptRequestAction(request.id, day, {
        totalCents,
        note: note.trim() || undefined,
      });
      if (result.ok) {
        modal.close();
        router.push(
          serializeRequests("/maker/requests", { accepted: request.id }),
        );
      } else if (CLEARED.has(result.code)) {
        // The refreshed page now shows why it's gone
        modal.close();
      } else if (result.code === "already_yours") {
        modal.close();
        router.push(`/maker/jobs/${encodeURIComponent(request.id)}`);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <>
      <Button
        fullWidth={fullWidth}
        aria-label={`Accept ${request.title}`}
        onPress={open}
      >
        {label}
      </Button>
      <Modal.Backdrop
        isOpen={modal.isOpen}
        onOpenChange={(isOpen) => {
          if (!isPending) modal.setOpen(isOpen);
        }}
      >
        <Modal.Container size="md" scroll="inside">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>
                Accept order <span className="font-mono">{request.id}</span>?
              </Modal.Heading>
              <p className="text-sm text-muted">
                <span className="tabular-nums">
                  {plural(models, "model")} · {plural(pieces, "piece")}
                  {known &&
                    request.grams !== undefined &&
                    request.minutes !== undefined &&
                    ` · ${request.grams} g · ${formatMinutes(request.minutes)}`}
                </span>{" "}
                · Customer in {request.customerArea} ·{" "}
                <span className="font-mono tabular-nums">
                  {formatKm(request.distanceKm)}
                </span>
              </p>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6">
              <ul
                aria-label="Models in this order"
                className="flex flex-col divide-y divide-separator"
              >
                {request.lines.map((line) => (
                  <li
                    key={line.id}
                    className="flex items-center gap-2 py-2 text-sm"
                  >
                    <span
                      aria-hidden="true"
                      className="size-7 shrink-0 rounded-lg border border-border"
                      style={{ backgroundColor: line.colour.hex }}
                    />
                    <span className="min-w-0 grow">
                      <span className="block font-medium">{line.name}</span>
                      <span className="block text-sm text-muted">
                        {MATERIAL_NAME[line.material]} · {line.colour.name} ·{" "}
                        <span className="font-mono tabular-nums">
                          ×{line.quantity}
                        </span>
                      </span>
                    </span>
                    {line.sourceUrl ? (
                      <ModelLink
                        url={line.sourceUrl}
                        className="text-sm whitespace-nowrap"
                      />
                    ) : (
                      line.grams !== undefined &&
                      line.minutes !== undefined && (
                        <span className="text-right text-sm whitespace-nowrap text-default-soft-foreground font-mono tabular-nums">
                          {line.grams} g · {formatMinutes(line.minutes)}
                        </span>
                      )
                    )}
                  </li>
                ))}
              </ul>

              <NumberField
                value={total ?? Number.NaN}
                onChange={(v) => {
                  setTotal(v);
                  setTotalError(undefined);
                }}
                minValue={0.01}
                maxValue={10000}
                isInvalid={Boolean(totalError)}
                aria-describedby={totalPrefixId}
                formatOptions={{
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                }}
                isRequired
                isDisabled={isPending}
              >
                <Label>Your total for this order</Label>
                <div className="flex items-center gap-2">
                  <span
                    id={totalPrefixId}
                    className="shrink-0 text-sm text-default-soft-foreground"
                  >
                    S$
                  </span>
                  <NumberField.Group className="flex-1">
                    <NumberField.Input className="font-mono tabular-nums" />
                  </NumberField.Group>
                </div>
                <Description>
                  One price for everything. The customer pays it before you
                  start printing.
                  {totalCents !== undefined && (
                    <span className="block">
                      You get{" "}
                      <span className="font-mono tabular-nums">
                        {formatSgd(
                          totalCents -
                            Math.round(
                              (totalCents * MAKER_COMMISSION_PERCENT) / 100,
                            ),
                        )}
                      </span>{" "}
                      after Tinkroo's {MAKER_COMMISSION_PERCENT}% fee.
                    </span>
                  )}
                </Description>
                <FieldError>{totalError}</FieldError>
              </NumberField>

              {estimate && (
                <div className="-mt-2 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <p className="text-default-soft-foreground">
                      Your prices come to{" "}
                      <span className="font-mono tabular-nums">
                        {formatSgd(estimate.cents)}
                      </span>{" "}
                      for this order. The customer saw about{" "}
                      <span className="font-mono tabular-nums">
                        {rangeSgd(estimate)}
                      </span>
                      .
                    </p>
                    {totalCents !== estimate.cents && (
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={isPending}
                        onPress={() => {
                          setTotal(estimate.cents / 100);
                          setTotalError(undefined);
                        }}
                      >
                        Use {formatSgd(estimate.cents)}
                      </Button>
                    )}
                  </div>
                  {isOver && (
                    <Alert status="warning">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Title>
                          That’s more than the customer expected.
                        </Alert.Title>
                        <Alert.Description>
                          To accept at this total, add a note saying what the
                          extra is for.
                        </Alert.Description>
                      </Alert.Content>
                    </Alert>
                  )}
                  {estimate.breakdown.length > 0 && (
                    <Disclosure>
                      <Disclosure.Heading>
                        <Disclosure.Trigger className="min-h-11 text-sm font-medium text-link">
                          How {formatSgd(estimate.cents)} was worked out
                          <Disclosure.Indicator />
                        </Disclosure.Trigger>
                      </Disclosure.Heading>
                      <Disclosure.Content>
                        <Disclosure.Body>
                          <dl className="flex flex-col text-sm">
                            {estimate.breakdown.map((b) => (
                              <div
                                key={b.label}
                                className="flex justify-between gap-2 py-1"
                              >
                                <dt className="text-muted">{b.label}</dt>
                                <dd className="text-right font-mono tabular-nums">
                                  {formatSgd(b.cents)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </Disclosure.Body>
                      </Disclosure.Content>
                    </Disclosure>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2 rounded-xl bg-surface-secondary p-4 text-sm">
                {prices ? (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-medium">Your rates</h3>
                      <Link
                        href={serializeOnboarding("/maker/onboarding", {
                          step: "prices",
                        })}
                        className="font-semibold no-underline"
                      >
                        Edit rates
                      </Link>
                    </div>
                    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                      {rateRows(prices).map(([k, v]) => (
                        <div
                          key={k}
                          className="flex justify-between gap-2 py-1"
                        >
                          <dt className="text-muted">{k}</dt>
                          <dd className="text-right font-mono tabular-nums">
                            {v}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {facts.length > 0 && (
                      <p className="text-sm text-default-soft-foreground tabular-nums">
                        This order: {facts.join(" · ")}.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-default-soft-foreground">
                    You haven't set your rates yet.{" "}
                    <Link
                      href={serializeOnboarding("/maker/onboarding", {
                        step: "prices",
                      })}
                    >
                      Edit rates
                    </Link>
                  </p>
                )}
              </div>

              <TextField value={note} onChange={setNote} isDisabled={isPending}>
                <Label>
                  Note for the customer{" "}
                  <span className="font-normal text-muted">
                    {isOver ? "(needed for this total)" : "(optional)"}
                  </span>
                </Label>
                <TextArea rows={2} maxLength={300} />
                <Description>
                  Say what's in the price, like design changes or finishing.
                </Description>
              </TextField>

              <RadioButtonGroup
                value={day}
                onChange={setDay}
                name="ready-on"
                variant="secondary"
                layout="grid"
                className="grid-cols-1 sm:grid-cols-3"
                isDisabled={isPending}
              >
                <Label className="col-span-full">When will it be ready?</Label>
                {readyOn.map((d) => (
                  <RadioButtonGroup.Item key={d.isoDate} value={d.isoDate}>
                    <RadioButtonGroup.Indicator />
                    <RadioButtonGroup.ItemContent>
                      <Label>
                        {d.usual
                          ? "Your usual"
                          : d.suggested
                            ? "Suggested"
                            : d.label}
                      </Label>
                      <Description className="font-mono tabular-nums">
                        {formatDay(d.isoDate)}
                      </Description>
                    </RadioButtonGroup.ItemContent>
                  </RadioButtonGroup.Item>
                ))}
                <Description className="col-span-full text-pretty">
                  {known && request.minutes !== undefined ? (
                    <>
                      About{" "}
                      <span className="font-mono tabular-nums">
                        {formatMinutes(request.minutes)}
                      </span>{" "}
                      of printing
                      {suggested && !suggested.usual
                        ? `, so we suggest ${weekday(suggested.isoDate)}`
                        : ""}
                      .
                    </>
                  ) : (
                    "Pick the day you can have it ready."
                  )}{" "}
                  The customer sees this date.
                </Description>
              </RadioButtonGroup>

              <ul className="flex flex-col gap-2 text-muted text-sm">
                {linked && (
                  <li className="flex items-start gap-2">
                    <LinkIcon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>
                      Linked models come with no size or estimates. Open each
                      link and check it fits your printer before you accept.
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-2">
                  <Wallet
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>
                    The customer sees your total and your note, then pays or
                    chooses another Maker. You start printing once they've paid.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Users
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>
                    {request.otherOwners > 0
                      ? `Sent to you and ${plural(request.otherOwners, "other Maker")}. The first to accept gets it.`
                      : "Sent to you only."}{" "}
                    <span className="font-mono tabular-nums">
                      {expiresIn(request.expiresAt, now).text}
                    </span>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0"
                  />
                  <span>
                    After you accept, the customer sees your postal code,{" "}
                    <span className="font-mono tabular-nums">{postalCode}</span>{" "}
                    ({ownerArea}), and you can chat. Never your street or unit.
                  </span>
                </li>
              </ul>

              <div aria-live="polite" className="empty:-mt-6">
                {error && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>Couldn't accept this order</Alert.Title>
                      <Alert.Description>{error}</Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
              </div>
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="outline" isDisabled={isPending}>
                Cancel
              </Button>
              <Button
                isPending={isPending}
                isDisabled={!day || needsNote}
                onPress={accept}
              >
                {acceptLabel}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}

/** The maker's saved rates as label and value rows. */
function rateRows(p: MakerPrices) {
  return [
    ["Minimum order", formatSgd(p.minOrderCents)],
    ["Setup fee", formatSgd(p.setupFeeCents)],
    ...(Object.entries(p.perGramCents) as [MaterialId, number][]).map(
      ([m, c]) => [MATERIAL_NAME[m], `${formatSgd(c)} / g`],
    ),
    ["Over 10 h", `${formatSgd(p.longPrintPerHourCents)} / h`],
    ["Multi-colour", `${formatSgd(p.multiColourPerModelCents)} / model`],
    ["Urgent", `${p.urgentPercent}% extra`],
    ...(p.bulk
      ? [["Bulk", `${p.bulk.pieces} for ${formatSgd(p.bulk.totalCents)}`]]
      : []),
  ];
}
