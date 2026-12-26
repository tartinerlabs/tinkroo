import {
  FieldGroup,
  type ObservableState,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host } from "@mobile/components/host";
import {
  type MakerSetup,
  notSaved,
  SaveToolbar,
  SetupFallback,
  STEP_COPY,
  saveFailed,
  toNumber,
  useAfterSave,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation } from "@tanstack/react-query";
import { MAKER_COMMISSION_PERCENT } from "@web/lib/data/mock-store";
import { useThemeColor } from "heroui-native";
import { useRef, useTransition } from "react";
import { Platform } from "react-native";

type MaterialId = MakerSetup["options"]["materials"][number]["id"];

/** Cents to a dollar field; not set yet is an empty field. */
const dollars = (cents?: number) =>
  cents === undefined ? "" : (cents / 100).toFixed(2);
const toCents = (text: string) => {
  const n = toNumber(text);
  return n === undefined ? undefined : Math.round(n * 100);
};

export default function PricesStepScreen() {
  const setup = useMakerSetup();
  if (!setup.data) return <SetupFallback setup={setup} />;
  return <PricesForm setup={setup.data} />;
}

function PricesForm({ setup }: { setup: MakerSetup }) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const afterSave = useAfterSave();
  const background = useThemeColor("background");
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const prices = setup.profile.prices;
  // Materials in stock, to price per gram.
  const materials = setup.profile.stock
    .filter((s) => s.colours.length > 0)
    .map((s) => ({
      id: s.material as MaterialId,
      name:
        setup.options.materials.find((m) => m.id === s.material)?.name ??
        s.material,
    }));

  const minOrder = useNativeState(dollars(prices?.minOrderCents));
  const setupFee = useNativeState(dollars(prices?.setupFeeCents));
  const longPrint = useNativeState(dollars(prices?.longPrintPerHourCents));
  const multiColour = useNativeState(dollars(prices?.multiColourPerModelCents));
  const urgent = useNativeState(
    prices?.urgentPercent === undefined ? "" : String(prices.urgentPercent),
  );
  const bulkPieces = useNativeState(
    prices?.bulk ? String(prices.bulk.pieces) : "",
  );
  const bulkPrice = useNativeState(dollars(prices?.bulk?.totalCents));
  // One field per material; the list is fixed while this screen is open.
  const perGram = useRef<Record<string, string>>(
    Object.fromEntries(
      materials.map((m) => [m.id, dollars(prices?.perGramCents[m.id])]),
    ),
  );
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: savePrices } = useMutation(
    trpc.maker.savePrices.mutationOptions(),
  );

  const field = {
    placeholderTextColor: fieldPlaceholder,
    selectionColor: accent,
    cursorColor: accent,
    style: fieldStyle,
    textStyle: { color: fieldForeground },
    keyboardType: "decimal-pad",
    maxLength: 8,
  } as const;

  const save = () => {
    const rates = {
      minOrderCents: toCents(minOrder.get()),
      setupFeeCents: toCents(setupFee.get()),
      longPrintPerHourCents: toCents(longPrint.get()),
      multiColourPerModelCents: toCents(multiColour.get()),
    };
    if (Object.values(rates).some((v) => v === undefined)) {
      notSaved("Enter every price, from S$ 0 to S$ 1,000.");
      return;
    }
    const urgentPercent = toNumber(urgent.get());
    if (urgentPercent === undefined) {
      notSaved("Enter an urgent extra from 0% to 200%.");
      return;
    }
    const grams = perGram.current;
    const perGramCents: Partial<Record<MaterialId, number>> = {};
    for (const m of materials) {
      const cents = toCents(grams[m.id] ?? "");
      if (cents === undefined) {
        notSaved(`Enter your price per gram for ${m.name}.`);
        return;
      }
      perGramCents[m.id] = cents;
    }
    const pieces = toNumber(bulkPieces.get());
    const total = toCents(bulkPrice.get());
    if ((pieces === undefined) !== (total === undefined)) {
      notSaved("Enter both the pieces and the price, or leave both empty.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await savePrices({
          minOrderCents: rates.minOrderCents ?? 0,
          setupFeeCents: rates.setupFeeCents ?? 0,
          longPrintPerHourCents: rates.longPrintPerHourCents ?? 0,
          multiColourPerModelCents: rates.multiColourPerModelCents ?? 0,
          perGramCents,
          urgentPercent,
          bulk:
            pieces !== undefined && total !== undefined
              ? { pieces, totalCents: total }
              : undefined,
        });
        if (!result.ok) {
          notSaved(result.error);
          return;
        }
        await afterSave("prices");
      } catch (error) {
        saveFailed(error);
      }
    });
  };

  const price = (
    title: string,
    value: ObservableState<string>,
    help?: string,
  ) => (
    <FieldGroup.Section title={title}>
      <TextInput
        {...field}
        value={value}
        placeholder="S$ 0.00"
        accessibilityLabel={title}
      />
      {help ? (
        <FieldGroup.SectionFooter>
          <Text>{help}</Text>
        </FieldGroup.SectionFooter>
      ) : null}
    </FieldGroup.Section>
  );

  return (
    <>
      <SaveToolbar onPress={save} disabled={isPending} />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section>
            <FieldGroup.SectionFooter>
              <Text>
                {`${STEP_COPY.prices.active} Tinkroo keeps ${MAKER_COMMISSION_PERCENT}% of that total as its fee, and you get the rest.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {price(
            "Minimum order (S$)",
            minOrder,
            "The least you charge for one order, however small.",
          )}
          {price(
            "Setup fee (S$ per order)",
            setupFee,
            "Added once to each order for getting the printer and files ready.",
          )}

          {materials.length > 0 ? (
            // eslint-disable-next-line react-hooks/refs -- each field keeps its own text; this only fills it in
            materials.map((m) => (
              <FieldGroup.Section key={m.id} title={`${m.name} (S$ per gram)`}>
                <TextInput
                  {...field}
                  defaultValue={perGram.current[m.id]}
                  onChangeText={(text) => {
                    perGram.current[m.id] = text;
                  }}
                  placeholder="S$ 0.00"
                  accessibilityLabel={`${m.name}, S$ per gram`}
                />
                <FieldGroup.SectionFooter>
                  <Text>From your filament in stock.</Text>
                </FieldGroup.SectionFooter>
              </FieldGroup.Section>
            ))
          ) : (
            <FieldGroup.Section title="Material">
              <FieldGroup.SectionFooter>
                <Text>
                  Add your filament in stock first, then price it here.
                </Text>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          )}

          {price(
            "Long prints (S$ per hour)",
            longPrint,
            "Only for prints over 10 hours, and then for every hour. A 12-hour print adds 12 × your rate. Prints of 10 hours or less have no time charge.",
          )}
          {price(
            "Multi-colour (S$ per model)",
            multiColour,
            "For each model printed in 2 or more colours.",
          )}

          <FieldGroup.Section title="Urgent orders (% extra)">
            <TextInput
              {...field}
              value={urgent}
              keyboardType="number-pad"
              maxLength={3}
              placeholder="0"
              accessibilityLabel="Urgent orders, percent extra"
            />
            <FieldGroup.SectionFooter>
              <Text>When a customer needs it sooner than your usual time.</Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Bulk orders (optional)">
            <TextInput
              {...field}
              value={bulkPieces}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="Pieces"
              accessibilityLabel="Bulk order, pieces"
            />
            <TextInput
              {...field}
              value={bulkPrice}
              placeholder="Price for them all, S$"
              accessibilityLabel="Bulk order, price in S$"
            />
            <FieldGroup.SectionFooter>
              <Text>
                One price for many copies of the same model. Leave empty if you
                don't offer one.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="Not set here yet">
            <FieldGroup.SectionFooter>
              <Text>
                Design changes and post-processing: add them to your total when
                you accept an order that needs them. Delivery: not offered yet.
                Pickup from you is always free.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
