import {
  FieldGroup,
  Host,
  ListItem,
  Picker,
  Text,
  TextInput,
  useNativeState,
} from "@expo/ui";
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
  expiresIn,
  km,
  materialName,
  plural,
  sgd,
} from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MakerPrices,
  MaterialId,
  ReadyOnOption,
  Request,
} from "@web/lib/data/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useThemeColor, useToast } from "heroui-native";
import { useState, useTransition } from "react";
import { Alert, View } from "react-native";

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
  const link = useThemeColor("link");
  const setup = useMakerSetup();
  const query = useQuery(trpc.maker.request.queryOptions({ id: requestId }));

  const cancel = (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button tintColor={link} onPress={() => router.back()}>
        Cancel
      </Stack.Toolbar.Button>
    </Stack.Toolbar>
  );

  if (!setup.data || !query.data) {
    return (
      <View className="flex-1 bg-background">
        {cancel}
        <SetupFallback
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
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [accent, fieldForeground, fieldPlaceholder] = useThemeColor([
    "accent",
    "field-foreground",
    "field-placeholder",
  ]);
  const suggested = readyOn.find((d) => d.suggested) ?? readyOn[0];
  const [day, setDay] = useState(suggested?.isoDate ?? "");
  const [total, setTotal] = useState("");
  const totalText = useNativeState("");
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

  const submit = () => {
    if (totalCents === undefined) {
      Alert.alert("Enter your total", "Enter your total for this order.");
      return;
    }
    startTransition(async () => {
      try {
        const result = await accept({
          id: request.id,
          readyOn: day,
          quote: { totalCents, note: note.trim() || undefined },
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
        disabled={isPending || !day}
        onPress={submit}
      />
      <Stack.Screen options={{ title: `Accept ${request.id}?` }} />
      <Host seedColor={accent} style={{ flex: 1 }}>
        <FieldGroup>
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
              style={{ width: "100%" }}
              textStyle={{ color: fieldForeground }}
            />
            <FieldGroup.SectionFooter>
              <Text>
                One price for everything. The customer pays it before you start
                printing.
              </Text>
            </FieldGroup.SectionFooter>
          </FieldGroup.Section>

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

          <FieldGroup.Section title="Note for the customer (optional)">
            <TextInput
              value={noteText}
              onChangeText={setNote}
              multiline
              maxLength={300}
              placeholder="Say what's in the price"
              accessibilityLabel="Note for the customer"
              placeholderTextColor={fieldPlaceholder}
              selectionColor={accent}
              cursorColor={accent}
              style={{ width: "100%" }}
              textStyle={{ color: fieldForeground }}
            />
            <FieldGroup.SectionFooter>
              <Text>Like design changes or finishing.</Text>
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
                  label={`${dayLabel(d.isoDate)}${d.suggested ? " (suggested)" : ""}`}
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

          <FieldGroup.Section title="Before you accept">
            {linked ? (
              <ListItem>
                Linked models come with no size or estimates. Open each link and
                check it fits your printer.
              </ListItem>
            ) : null}
            <ListItem>
              The customer sees your total and your note, then pays or chooses
              another Maker. You start printing once they've paid.
            </ListItem>
            <ListItem>
              {`${
                request.otherOwners > 0
                  ? `Sent to you and ${plural(request.otherOwners, "other Maker")}. The first to accept gets it.`
                  : "Sent to you only."
              } ${expiresIn(request.expiresAt).text}.`}
            </ListItem>
            <ListItem>
              {`After you accept, the customer sees your postal code, ${postalCode} (${area}), and you can chat. Never your street or unit.`}
            </ListItem>
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}
