import {
  Button,
  Collapsible,
  FieldGroup,
  ListItem,
  Picker,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
import { scrollContentBackground } from "@expo/ui/swift-ui/modifiers";
import { useFieldStyle } from "@mobile/components/field-style";
import { CloseToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import {
  SaveToolbar,
  SetupFallback,
  saveFailed,
  toNumber,
  useMakerSetup,
} from "@mobile/components/maker-setup";
import {
  dayLabel,
  duration,
  km,
  materialName,
  youGet,
} from "@mobile/data/jobs";
import { plural, sgd } from "@mobile/data/orders";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MakerPrices,
  MaterialId,
  ReadyOnOption,
  Request,
} from "@web/lib/data/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useState, useTransition } from "react";
import { Alert, Platform, View } from "react-native";

/** "36–50": the range the customer saw, in whole dollars. */
const range = (lowCents: number, highCents: number) =>
  `${Math.floor(lowCents / 100)}–${Math.ceil(highCents / 100)}`;

/** The estimate as text for the total field, e.g. "42.80". */
const toField = (cents: number) => (cents / 100).toFixed(2);

/** Outcomes where the request is gone: the screens behind show why. */
const CLEARED = new Set(["taken", "cancelled", "expired"]);

/** The Maker's saved rates as label and value rows. */
function rateRows(p: MakerPrices): [string, string][] {
  return [
    ["Minimum order", sgd(p.minOrderCents)],
    ["Setup fee", sgd(p.setupFeeCents)],
    ...(Object.entries(p.perGramCents) as [MaterialId, number][]).map(
      ([m, c]): [string, string] => [materialName(m), `${sgd(c)} / g`],
    ),
    ["Over 10 h", `${sgd(p.longPrintPerHourCents)} / h`],
    ["Multi-colour", `${sgd(p.multiColourPerModelCents)} / model`],
    ["Urgent", `${p.urgentPercent}% extra`],
    ...(p.bulk
      ? [
          ["Bulk", `${p.bulk.pieces} for ${sgd(p.bulk.totalCents)}`] as [
            string,
            string,
          ],
        ]
      : []),
  ];
}

/**
 * Accepting a request takes the whole order, with one total, a note and the
 * day it will be ready, as on the web.
 */
export default function AcceptScreen() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const trpc = useTRPC();
  const setup = useMakerSetup();
  const query = useQuery(trpc.maker.request.queryOptions({ id: requestId }));

  const cancel = <CloseToolbar />;

  if (query.isSuccess && !query.data) {
    return (
      <View className="flex-1 bg-background">
        {cancel}
        <Host style={{ flex: 1 }}>
          <FieldGroup>
            <FieldGroup.Section>
              <ListItem supportingText="It may have been sent to other Makers only.">
                Request not found
              </ListItem>
            </FieldGroup.Section>
          </FieldGroup>
        </Host>
      </View>
    );
  }

  if (!setup.data || !query.data) {
    return (
      <View className="flex-1 bg-background">
        {cancel}
        <SetupFallback
          title="Couldn't load this request"
          setup={{
            isPending: setup.isPending || query.isPending,
            isFetching: setup.isFetching || query.isFetching,
            refetch: () => {
              setup.refetch();
              query.refetch();
            },
          }}
        />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      {cancel}
      <AcceptForm
        data={query.data}
        prices={setup.data.profile.prices}
        postalCode={setup.data.profile.postalCode}
        area={setup.data.profile.area}
      />
    </View>
  );
}

function AcceptForm({
  data: { request, readyOn },
  prices,
  postalCode,
  area,
}: {
  data: { request: Request; readyOn: ReadyOnOption[] };
  prices?: MakerPrices;
  postalCode: string;
  area: string;
}) {
  const fieldStyle = useFieldStyle();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const background = useThemeColor("background");
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const suggested = readyOn.find((d) => d.suggested) ?? readyOn[0];
  const [day, setDay] = useState(suggested?.isoDate ?? "");
  const { estimate } = request;
  // The total starts at this Maker's own estimate, when there is one.
  const [total, setTotal] = useState(estimate ? toField(estimate.cents) : "");
  const totalText = useNativeState(estimate ? toField(estimate.cents) : "");
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);
  const [note, setNote] = useState("");
  const noteText = useNativeState("");
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: accept } = useMutation(
    trpc.maker.acceptRequest.mutationOptions(),
  );

  const { models } = request;
  const linked = request.lines.some((l) => l.sourceUrl);
  // Totals only when every line has them; linked models have none.
  const known = request.lines.every(
    (l) => l.grams !== undefined && l.minutes !== undefined,
  );
  const amount = toNumber(total);
  const totalCents =
    amount !== undefined && amount >= 0.01
      ? Math.round(amount * 100)
      : undefined;

  // A warning, not a block: the Maker may have a reason to go under
  const belowMinimum =
    totalCents !== undefined &&
    prices !== undefined &&
    totalCents < prices.minOrderCents;

  // Above the range the customer saw, the note has to say what the extra is for.
  const isAboveEstimate =
    estimate !== undefined &&
    totalCents !== undefined &&
    totalCents > estimate.highCents;
  const isNoteMissing = isAboveEstimate && note.trim() === "";
  const isEstimateChanged =
    estimate !== undefined && totalCents !== estimate.cents;
  const applyEstimate = () => {
    if (!estimate) return;
    const text = toField(estimate.cents);
    setTotal(text);
    totalText.set(text);
  };
  const worked = estimate
    ? `Worked out from your prices${request.grams !== undefined && request.minutes !== undefined ? `: ${request.grams} g of filament and ${duration(request.minutes)} of printing` : ""}. The customer saw about S$ ${range(estimate.lowCents, estimate.highCents)}. `
    : "";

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
    ...(known ? [...gramsBy].map(([m, g]) => `${materialName(m)} ${g} g`) : []),
    known && request.minutes !== undefined
      ? `${duration(request.minutes)} in all`
      : undefined,
    longest !== undefined ? `longest print ${duration(longest)}` : undefined,
  ].filter(Boolean);

  // Sending the total can't be taken back, so it asks first.
  const confirm = () => {
    if (totalCents === undefined) return;
    Alert.alert(
      `Accept for ${sgd(totalCents)}?`,
      `The customer sees your total of ${sgd(totalCents)} and will be asked to pay. ${youGet(totalCents)}. You start printing once they've paid.`,
      [
        { text: "Not yet", style: "cancel" },
        { text: "Accept", onPress: () => submit(totalCents) },
      ],
    );
  };

  const submit = (cents: number) => {
    startTransition(async () => {
      try {
        const result = await accept({
          id: request.id,
          readyOn: day,
          quote: { totalCents: cents, note: note.trim() || undefined },
        });
        await Promise.all(
          [
            trpc.maker.requests.queryKey(),
            trpc.maker.jobs.queryKey(),
            trpc.maker.counts.queryKey(),
            trpc.maker.request.queryKey({ id: request.id }),
          ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        );
        if (result.ok || result.code === "already_yours") {
          router.dismissTo({
            pathname: "/jobs/[jobId]",
            params: { jobId: request.id },
          });
          if (result.ok)
            toast.show({
              label: "Accepted. The customer sees your total next.",
            });
        } else if (CLEARED.has(result.code)) {
          router.back();
          toast.show({ label: result.error });
        } else {
          Alert.alert("Couldn't accept this order", result.error);
        }
      } catch (error) {
        saveFailed(error, "Couldn't accept this order");
      }
    });
  };

  return (
    <>
      <SaveToolbar
        label={
          totalCents !== undefined ? `Accept for ${sgd(totalCents)}` : "Accept"
        }
        disabled={
          isPending || !day || totalCents === undefined || isNoteMissing
        }
        onPress={confirm}
      />
      <Stack.Screen options={{ title: "Accept request" }} />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup
          style={{ backgroundColor: background }}
          modifiers={
            Platform.OS === "ios"
              ? [scrollContentBackground("hidden")]
              : undefined
          }
        >
          <FieldGroup.Section
            title={`${plural(models, "model")} · ${plural(request.pieces, "piece")} · ${request.customerArea} · ${km(request.distanceKm)}`}
          >
            {request.lines.map((line) => (
              <ListItem
                key={line.id}
                supportingText={`${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`}
              >
                {line.name}
              </ListItem>
            ))}
            {linked ? (
              <FieldGroup.SectionFooter>
                <Text>
                  Linked models come with no size or estimates. Open each link
                  and check it fits your printer.
                </Text>
              </FieldGroup.SectionFooter>
            ) : null}
          </FieldGroup.Section>

          <FieldGroup.Section title="Your total for this order (S$)">
            <TextInput
              value={totalText}
              onChangeText={setTotal}
              keyboardType="decimal-pad"
              placeholder="0.00"
              accessibilityLabel="Your total for this order, in Singapore dollars"
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={fieldStyle}
              textStyle={{ color: fieldForeground }}
            />
            {totalCents !== undefined ? (
              <ListItem>{youGet(totalCents)}</ListItem>
            ) : null}
            {estimate && isEstimateChanged ? (
              <Button
                variant="text"
                label={`Use ${sgd(estimate.cents)}`}
                onPress={applyEstimate}
              />
            ) : null}
            <FieldGroup.SectionFooter>
              <Text>
                {`${isAboveEstimate ? "That’s more than the customer expected. To accept at this total, add a note saying what the extra is for. " : ""}${worked}${belowMinimum && prices ? `Below your ${sgd(prices.minOrderCents)} minimum order. ` : ""}One price for everything. The customer sees it with your note, then pays or chooses another Maker. You start printing once they've paid. They also see your postal code, ${postalCode} (${area}), never your street or unit.`}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          {estimate && estimate.breakdown.length > 0 ? (
            <FieldGroup.Section>
              <Collapsible
                label={`How ${sgd(estimate.cents)} was worked out`}
                isOpen={isBreakdownOpen}
                onOpenChange={setIsBreakdownOpen}
              >
                {estimate.breakdown.map((row) => (
                  <ListItem
                    key={row.label}
                    trailing={<Text>{sgd(row.cents)}</Text>}
                  >
                    {row.label}
                  </ListItem>
                ))}
              </Collapsible>
            </FieldGroup.Section>
          ) : null}

          <FieldGroup.Section title="Your rates">
            {prices ? (
              rateRows(prices).map(([label, value]) => (
                <ListItem key={label} trailing={<Text>{value}</Text>}>
                  {label}
                </ListItem>
              ))
            ) : (
              <ListItem onPress={() => router.push("/maker-setup/prices")}>
                You haven't set your rates yet. Set them
              </ListItem>
            )}
            {prices && facts.length > 0 ? (
              <FieldGroup.SectionFooter>
                <Text>{`This order: ${facts.join(" · ")}.`}</Text>
              </FieldGroup.SectionFooter>
            ) : null}
          </FieldGroup.Section>

          <FieldGroup.Section
            title={
              isAboveEstimate
                ? "Note for the customer (needed)"
                : "Note for the customer (optional)"
            }
          >
            <TextInput
              value={noteText}
              onChangeText={setNote}
              multiline
              maxLength={300}
              placeholder="Say what's in the price"
              accessibilityLabel={
                isAboveEstimate
                  ? "Note for the customer, needed to accept at this total"
                  : "Note for the customer"
              }
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={fieldStyle}
              textStyle={{ color: fieldForeground }}
            />
            <FieldGroup.SectionFooter>
              <Text>
                {isNoteMissing
                  ? "Say what the extra is for, like sanding or a design change."
                  : "Like design changes or finishing."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

          <FieldGroup.Section title="When will it be ready?">
            <Picker
              selectedValue={day}
              onValueChange={(value: string) => setDay(value)}
              accessibilityLabel="When will it be ready?"
            >
              {readyOn.map((d) => (
                <Picker.Item
                  key={d.isoDate}
                  label={`${dayLabel(d.isoDate)}${d.usual ? " (your usual)" : d.suggested ? " (suggested)" : ""}`}
                  value={d.isoDate}
                />
              ))}
            </Picker>
            <FieldGroup.SectionFooter>
              <Text>
                {known && request.minutes !== undefined
                  ? `About ${duration(request.minutes)} of printing. The customer sees this date.`
                  : "Pick the day you can have it ready. The customer sees this date."}
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
