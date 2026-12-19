import { Button, Host } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import {
  closedText,
  dimensions,
  duration,
  expiresIn,
  km,
  materialName,
  plural,
  sentTo,
} from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LineCheck } from "@web/lib/data/types";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openBrowserAsync } from "expo-web-browser";
import {
  Card,
  Chip,
  Separator,
  Typography,
  useThemeColor,
  useToast,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import { ActivityIndicator, Platform, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

/** Whether the Maker's printer and stock suit a line. */
function checkText(check: LineCheck, linked: boolean) {
  if (!check.fits) return { text: "Too big for your printer", tone: "danger" };
  if (!check.inStock) return { text: "Not in your stock", tone: "warning" };
  if (linked) return { text: "In stock, check the link", tone: "warning" };
  return { text: "Fits, in stock", tone: "success" };
}

/** One request with all its models, before accepting: no name, no files. */
export default function RequestScreen() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [muted, accent, danger, warning, success, link] = useThemeColor([
    "muted",
    "accent",
    "danger",
    "warning",
    "success",
    "link",
  ]);
  const query = useQuery(trpc.maker.request.queryOptions({ id: requestId }));
  const [isPending, startTransition] = useTransition();
  const { mutateAsync: decline } = useMutation(
    trpc.maker.declineRequest.mutationOptions(),
  );
  const { mutateAsync: undo } = useMutation(
    trpc.maker.undoDeclineRequest.mutationOptions(),
  );

  if (query.isPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel="Loading request" />
      </View>
    );
  }

  if (!query.data) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
      >
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={query.isError ? "wifi.exclamationmark" : "tray"}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {query.isError
                ? "Couldn't load this request"
                : "Request not found"}
            </EmptyState.Title>
            <EmptyState.Description>
              {query.isError
                ? "Check your connection and try again."
                : "It may have been sent to other Makers only."}
            </EmptyState.Description>
          </EmptyState.Header>
          {query.isError ? (
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant="filled"
                  label="Try again"
                  onPress={() => query.refetch()}
                />
              </Host>
            </EmptyState.Content>
          ) : null}
        </EmptyState>
      </ScrollView>
    );
  }

  const { request: r } = query.data;
  const open = r.state === "open";
  const expiry = expiresIn(r.expiresAt);
  const linked = r.lines.filter((l) => l.sourceUrl).length;
  const toneColor = { danger, warning, success } as Record<string, string>;

  /** Refetch the request and the inbox after a change. */
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.maker.request.queryKey({ id: requestId }),
      }),
      queryClient.invalidateQueries({
        queryKey: trpc.maker.requests.queryKey(),
      }),
      queryClient.invalidateQueries({ queryKey: trpc.maker.counts.queryKey() }),
    ]);

  const run = (action: typeof decline, failed: string) =>
    startTransition(async () => {
      try {
        const result = await action({ id: r.id });
        if (!result.ok) toast.show({ label: result.error });
        await refresh();
      } catch {
        toast.show({ label: failed });
      }
    });

  const facts: [string, string][] = [
    ["Customer in", `${r.customerArea} · ${km(r.distanceKm)}`],
    ["Sent to", sentTo(r.otherOwners)],
    ...(r.fileCount > 0
      ? ([["Files", `${r.fileCount}, ready after you accept`]] as [
          string,
          string,
        ][])
      : []),
    ...(linked > 0
      ? ([
          [
            "Links",
            `${linked === r.models ? "Sent as links" : `${plural(linked, "model")} sent as a link`}, no size or estimates`,
          ],
        ] as [string, string][])
      : []),
  ];
  const [closedTitle, closedBody] = closedText(r);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-5"
    >
      <Stack.Screen options={{ title: `Request from ${r.customerArea}` }} />

      <View className="gap-1.5 px-1">
        {open ? (
          <View className="items-start">
            <Chip
              size="sm"
              variant="soft"
              color={expiry.soon ? "warning" : "default"}
            >
              <Chip.Label>{expiry.text}</Chip.Label>
            </Chip>
          </View>
        ) : null}
        <Typography.Heading type="h3" accessibilityRole="header">
          {`${plural(r.models, "model")}, ${plural(r.pieces, "piece")}`}
        </Typography.Heading>
        <Typography.Paragraph type="body-sm" color="muted">
          One request from one customer. Accepting takes all of it: one pickup,
          one chat.
        </Typography.Paragraph>
      </View>

      <Card>
        <Card.Body className="gap-3">
          {r.lines.map((line, index) => {
            const check = checkText(line.check, !line.sizeMm);
            return (
              <Fragment key={line.id}>
                {index > 0 ? <Separator /> : null}
                <View className="flex-row gap-3">
                  <View
                    accessible={false}
                    className="size-10 rounded-lg border border-border"
                    // The model's own filament colour (data, not a theme colour).
                    style={{ backgroundColor: line.colour.hex }}
                  />
                  <View className="flex-1 gap-0.5">
                    <Typography weight="medium">{line.name}</Typography>
                    <Typography type="body-sm" color="muted">
                      {`${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`}
                    </Typography>
                    <Typography
                      type="body-sm"
                      color="muted"
                      className="font-mono"
                    >
                      {[
                        line.sizeMm
                          ? dimensions(line.sizeMm)
                          : "Check the link",
                        line.grams !== undefined ? `${line.grams} g` : null,
                        line.minutes !== undefined
                          ? duration(line.minutes)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Typography>
                    <Typography
                      type="body-sm"
                      style={{ color: toneColor[check.tone] }}
                    >
                      {check.text}
                    </Typography>
                    {line.sourceUrl ? (
                      <Typography
                        type="body-sm"
                        accessibilityRole="link"
                        style={{ color: link }}
                        onPress={() =>
                          line.sourceUrl &&
                          openBrowserAsync(line.sourceUrl).catch(() =>
                            toast.show({ label: "Couldn't open the link" }),
                          )
                        }
                      >
                        Open the model page
                      </Typography>
                    ) : null}
                    {line.note ? (
                      <Typography type="body-sm" color="muted">
                        {`Customer's note: ${line.note}`}
                      </Typography>
                    ) : null}
                  </View>
                </View>
              </Fragment>
            );
          })}
          <Separator />
          <View className="flex-row justify-between">
            <Typography weight="semibold">Total</Typography>
            <Typography weight="semibold" className="font-mono">
              {[
                `×${r.pieces}`,
                r.grams !== undefined ? `${r.grams} g` : null,
                r.minutes !== undefined ? duration(r.minutes) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
          </View>
        </Card.Body>
      </Card>

      <Card>
        <Card.Body className="gap-2">
          {facts.map(([label, value]) => (
            <View key={label} className="flex-row justify-between gap-4">
              <Typography type="body-sm" color="muted">
                {label}
              </Typography>
              <Typography type="body-sm" className="flex-1 text-right">
                {value}
              </Typography>
            </View>
          ))}
        </Card.Body>
      </Card>

      {open ? (
        <View className="gap-3">
          <Typography.Paragraph type="body-sm" color="muted" className="px-1">
            You can't accept part of a request. If one model doesn't suit you,
            decline and the customer's other Makers can still take it.
          </Typography.Paragraph>
          {linked > 0 ? (
            <Card>
              <Card.Body className="gap-1">
                <Card.Title>Check the linked models first</Card.Title>
                <Card.Description>
                  Open each link and make sure the model fits your printer
                  before you accept.
                </Card.Description>
              </Card.Body>
            </Card>
          ) : null}
          <Host matchContents={{ vertical: true }} seedColor={accent}>
            <Button
              variant="filled"
              label={r.models > 1 ? `Accept all ${r.models} models` : "Accept"}
              modifiers={largeButton}
              style={{ width: "100%" }}
              onPress={() =>
                router.push({
                  pathname: "/accept/[requestId]",
                  params: { requestId: r.id },
                })
              }
            />
          </Host>
          <Host matchContents={{ vertical: true }} seedColor={accent}>
            <Button
              variant="outlined"
              label="Decline"
              modifiers={largeButton}
              style={{ width: "100%" }}
              onPress={
                isPending
                  ? undefined
                  : () => run(decline, "Couldn't decline it. Try again.")
              }
            />
          </Host>
        </View>
      ) : (
        <View className="gap-3">
          <Card>
            <Card.Body className="gap-1">
              <Card.Title>{closedTitle}</Card.Title>
              <Card.Description>{closedBody}</Card.Description>
            </Card.Body>
          </Card>
          {r.state === "declined" ? (
            <Host matchContents={{ vertical: true }} seedColor={accent}>
              <Button
                variant="outlined"
                label="Undo decline"
                modifiers={largeButton}
                style={{ width: "100%" }}
                onPress={
                  isPending
                    ? undefined
                    : () => run(undo, "Couldn't undo it. Try again.")
                }
              />
            </Host>
          ) : null}
          {r.state === "accepted" ? (
            <Host matchContents={{ vertical: true }} seedColor={accent}>
              <Button
                variant="filled"
                label="Open the job"
                modifiers={largeButton}
                style={{ width: "100%" }}
                onPress={() =>
                  router.replace({
                    pathname: "/jobs/[jobId]",
                    params: { jobId: r.id },
                  })
                }
              />
            </Host>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}
