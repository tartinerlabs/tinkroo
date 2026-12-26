"use client";

import {
  Alert,
  Button,
  buttonVariants,
  Description,
  FieldError,
  Fieldset,
  Form,
  Label,
  Link,
  NumberField,
} from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import { savePricesAction } from "@web/lib/actions";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import type { MakerPrices, Material, MaterialId } from "@web/lib/data/types";
import NextLink from "next/link";
import { type FormEvent, useState, useTransition } from "react";
import { serializeOnboarding } from "../search-params";

type Props = {
  /** Materials in stock, to price per gram. */
  materials: Pick<Material, "id" | "name">[];
  prices?: MakerPrices;
  /** Where to go after saving. */
  next: string;
};

type Key =
  | "minOrder"
  | "setupFee"
  | "longPrint"
  | "multiColour"
  | "urgent"
  | "bulkPieces"
  | "bulkPrice";

const MONEY = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
const WHOLE = { maximumFractionDigits: 0 };

/** Cents to dollars for a field; not set yet shows an empty field. */
const dollars = (cents?: number) =>
  cents === undefined ? Number.NaN : cents / 100;
const cents = (dollars: number) => Math.round(dollars * 100);

export function PricesForm({ materials, prices, next }: Props) {
  const [values, setValues] = useState<Record<Key, number>>(() => ({
    minOrder: dollars(prices?.minOrderCents),
    setupFee: dollars(prices?.setupFeeCents),
    longPrint: dollars(prices?.longPrintPerHourCents),
    multiColour: dollars(prices?.multiColourPerModelCents),
    urgent: prices?.urgentPercent ?? Number.NaN,
    bulkPieces: prices?.bulk?.pieces ?? Number.NaN,
    bulkPrice: dollars(prices?.bulk?.totalCents),
  }));
  const [perGram, setPerGram] = useState(
    () =>
      Object.fromEntries(
        materials.map((m) => [m.id, dollars(prices?.perGramCents[m.id])]),
      ) as Partial<Record<MaterialId, number>>,
  );
  const [error, setError] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const set = (key: Key) => (v: number) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBulkError(null);
    const hasPieces = !Number.isNaN(values.bulkPieces);
    const hasPrice = !Number.isNaN(values.bulkPrice);
    if (hasPieces !== hasPrice) {
      setBulkError("Enter both the pieces and the price, or leave both empty.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await savePricesAction(
          {
            minOrderCents: cents(values.minOrder),
            setupFeeCents: cents(values.setupFee),
            perGramCents: Object.fromEntries(
              materials.map((m) => [m.id, cents(perGram[m.id] ?? Number.NaN)]),
            ),
            longPrintPerHourCents: cents(values.longPrint),
            multiColourPerModelCents: cents(values.multiColour),
            urgentPercent: values.urgent,
            bulk:
              hasPieces && hasPrice
                ? {
                    pieces: values.bulkPieces,
                    totalCents: cents(values.bulkPrice),
                  }
                : undefined,
          },
          next,
        );
        if (!result.ok) setError(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <Form onSubmit={submit} className="flex flex-col gap-6">
      <p className="text-sm text-muted">
        Tinkroo keeps {MAKER_COMMISSION_PERCENT}% of your total on each order as
        its fee. You get the rest.
      </p>
      <Fieldset>
        <Fieldset.Legend>Every order</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <PriceField
            id="price-min"
            label="Minimum order"
            help="The least you charge for one order, however small."
            value={values.minOrder}
            onChange={set("minOrder")}
          />
          <PriceField
            id="price-setup"
            label="Setup fee"
            help="Added once to each order for getting the printer and files ready."
            unit="per order"
            value={values.setupFee}
            onChange={set("setupFee")}
          />
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Material</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          {materials.length > 0 ? (
            materials.map((m) => (
              <PriceField
                key={m.id}
                id={`price-${m.id}`}
                minValue={0.01}
                label={m.name}
                help="From your filament in stock."
                unit="per gram"
                value={perGram[m.id] ?? Number.NaN}
                onChange={(v) => setPerGram((prev) => ({ ...prev, [m.id]: v }))}
              />
            ))
          ) : (
            <Description>
              Add your filament in stock first, then price it here.{" "}
              <Link
                href={serializeOnboarding("/maker/onboarding", {
                  step: "filament",
                })}
              >
                Add filament
              </Link>
            </Description>
          )}
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Print time</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <PriceField
            id="price-hour"
            label="Long prints"
            help="Only for prints over 10 hours, and then for every hour. A 12-hour print adds 12 × your rate. Prints of 10 hours or less have no time charge."
            unit="per hour"
            value={values.longPrint}
            onChange={set("longPrint")}
          />
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>Extras</Fieldset.Legend>
        <Fieldset.Group className="flex flex-col gap-4">
          <PriceField
            id="price-colour"
            label="Multi-colour"
            help="For each model printed in 2 or more colours."
            unit="per model"
            value={values.multiColour}
            onChange={set("multiColour")}
          />
          <NumberField
            name="urgent"
            value={values.urgent}
            onChange={set("urgent")}
            minValue={0}
            maxValue={200}
            formatOptions={WHOLE}
            isRequired
            aria-describedby="price-urgent-unit"
            className={ROW}
          >
            <Label className={ROW_LABEL}>Urgent orders</Label>
            <div className={ROW_INPUT}>
              <span aria-hidden="true" className="w-5.5 shrink-0" />
              <NumberField.Group className="w-28">
                <NumberField.Input className="text-right font-mono tabular-nums" />
              </NumberField.Group>
              <span id="price-urgent-unit" className="text-sm text-muted">
                % extra
              </span>
            </div>
            <Description className={ROW_HELP}>
              When a customer needs it sooner than your usual time.
            </Description>
            <FieldError className={ROW_ERROR} />
          </NumberField>
        </Fieldset.Group>
      </Fieldset>

      <Fieldset>
        <Fieldset.Legend>
          Bulk orders <span className="font-normal text-muted">(optional)</span>
        </Fieldset.Legend>
        <Description>
          One price for many copies of the same model. Leave empty if you don't
          offer one.
        </Description>
        <Fieldset.Group className="flex flex-row flex-wrap items-start gap-2">
          <NumberField
            name="bulkPieces"
            value={values.bulkPieces}
            onChange={set("bulkPieces")}
            minValue={2}
            maxValue={1000}
            formatOptions={WHOLE}
            isInvalid={Boolean(bulkError)}
            aria-describedby="price-bulk-pieces-unit"
          >
            <Label>Pieces</Label>
            <div className="flex items-center gap-2">
              <NumberField.Group className="w-24">
                <NumberField.Input className="text-right font-mono tabular-nums" />
              </NumberField.Group>
              <span id="price-bulk-pieces-unit" className="text-sm text-muted">
                pieces for
              </span>
            </div>
          </NumberField>
          <PriceField
            id="price-bulk"
            minValue={0.01}
            maxValue={10000}
            label="Bulk price"
            value={values.bulkPrice}
            onChange={set("bulkPrice")}
            isRequired={false}
            isInvalid={Boolean(bulkError)}
            row={false}
          />
        </Fieldset.Group>
        {bulkError && (
          <p role="alert" className="text-sm text-danger">
            {bulkError}
          </p>
        )}
      </Fieldset>

      <div className="flex flex-col gap-2 rounded-xl bg-default-soft px-4 py-4 text-sm text-default-soft-foreground">
        <p className="font-semibold">Not set here yet</p>
        <p>
          <span className="font-medium">
            Design changes and post-processing:
          </span>{" "}
          add them to your total when you accept an order that needs them.
        </p>
        <p>
          <span className="font-medium">Delivery:</span> not offered yet. Pickup
          from you is always free.
        </p>
      </div>

      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Not saved</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="flex gap-2">
        <Button type="submit" isPending={isPending}>
          Save prices
        </Button>
        <NextLink
          href="/maker/onboarding"
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </NextLink>
      </div>
    </Form>
  );
}

// One price per row: label and help on the left, the amount on the right.
const ROW =
  "grid gap-x-6 gap-y-1 border-t border-separator pt-4 md:grid-cols-2";
const ROW_LABEL = "font-medium md:col-start-1 md:row-start-1";
const ROW_INPUT =
  "flex items-center gap-2 md:col-start-2 md:row-span-2 md:row-start-1";
const ROW_HELP = "md:col-start-1 md:row-start-2";
const ROW_ERROR = "md:col-start-2";

/** A dollar amount: "S$" before the input and the unit after it. */
function PriceField({
  id,
  label,
  help,
  unit,
  value,
  onChange,
  isRequired = true,
  isInvalid,
  minValue = 0,
  maxValue = 1000,
  row = true,
}: {
  id: string;
  label: string;
  help?: string;
  unit?: string;
  value: number;
  onChange: (v: number) => void;
  isRequired?: boolean;
  isInvalid?: boolean;
  minValue?: number;
  maxValue?: number;
  /** Label and help on the left, the amount on the right. */
  row?: boolean;
}) {
  return (
    <NumberField
      name={id}
      value={value}
      onChange={onChange}
      minValue={minValue}
      maxValue={maxValue}
      formatOptions={MONEY}
      isRequired={isRequired}
      isInvalid={isInvalid}
      aria-describedby={unit ? `${id}-pre ${id}-unit` : `${id}-pre`}
      className={row ? ROW : undefined}
    >
      <Label className={row ? ROW_LABEL : undefined}>{label}</Label>
      <div className={row ? ROW_INPUT : "flex items-center gap-2"}>
        <span
          id={`${id}-pre`}
          className="w-5.5 shrink-0 text-sm text-default-soft-foreground"
        >
          S$
        </span>
        <NumberField.Group className="w-28">
          <NumberField.Input className="text-right font-mono tabular-nums" />
        </NumberField.Group>
        {unit && (
          <span
            id={`${id}-unit`}
            className="text-sm whitespace-nowrap text-default-soft-foreground"
          >
            {unit}
          </span>
        )}
      </div>
      {help && (
        <Description className={row ? ROW_HELP : undefined}>{help}</Description>
      )}
      <FieldError className={row ? ROW_ERROR : undefined} />
    </NumberField>
  );
}
