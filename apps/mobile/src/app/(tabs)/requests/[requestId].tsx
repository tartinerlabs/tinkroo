import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import {
  closedText,
  dimensions,
  duration,
  expiresIn,
  km,
  materialName,
} from "@mobile/data/jobs";
import { plural } from "@mobile/data/orders";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { LineCheck } from "@web/lib/data/types";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { openBrowserAsync } from "expo-web-browser";
import {
  Card,
  Chip,
  ListGroup,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import { Platform, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];
const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];
/** Gives the small text buttons a 44pt tap target. */
const tapTarget = Platform.OS === "ios" ? [frame({ minHeight: 44 })] : [];

/** Whether the Maker's printer and stock suit a line. */
function checkText(check: LineCheck, linked: boolean) {
  if (!check.fits) return { text: "Too big for your printer", tone: "danger" };
  if (!check.inStock) return { text: "Not in your stock", tone: "warning" };
  if (linked)
    return {
      text: "Size unknown. Check it fits your printer",
      tone: "warning",
    };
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
      // The same view and scroll view as the request itself, so iOS keeps one
      // scroll view clear of the tab bar from the start
      <View className="flex-1 bg-background">
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center p-4"
        >
          <SkeletonGroup
            accessible
            accessibilityLabel="Loading request"
            className="gap-6"
          >
            <View className="items-start gap-2 px-1">
              <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
              <SkeletonGroup.Item className="h-8 w-3/4 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-1/3 rounded-md" />
            </View>
            <ListGroup>
              {[0, 1].map((index) => (
                <Fragment key={index}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item>
                    <ListGroup.ItemPrefix>
                      <SkeletonGroup.Item className="size-14 rounded-xl" />
                    </ListGroup.ItemPrefix>
                    <ListGroup.ItemContent className="gap-2">
                      <SkeletonGroup.Item className="h-4 w-2/3 rounded-md" />
                      <SkeletonGroup.Item className="h-3 w-1/2 rounded-md" />
                      <SkeletonGroup.Item className="h-3 w-3/4 rounded-md" />
                    </ListGroup.ItemContent>
                  </ListGroup.Item>
                </Fragment>
              ))}
            </ListGroup>
          </SkeletonGroup>
        </ScrollView>
      </View>
    );
  }

  if (!query.data) {
    return (
      <View className="flex-1 bg-background">
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
        >
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <SymbolView
                  name={
                    query.isError
                      ? { ios: "wifi.exclamationmark", android: "wifi_off" }
                      : { ios: "tray", android: "inbox" }
                  }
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
      </View>
    );
  }

  const { request: r } = query.data;
  const open = r.state === "open";
  const expiry = expiresIn(r.expiresAt);
  const linked = r.lines.filter((l) => l.sourceUrl).length;
  const toneClass: Record<string, string> = {
    danger: "text-danger",
    warning: "text-warning",
    success: "text-success",
  };
  const toneSymbol = {
    danger: { ios: "xmark.circle.fill", android: "cancel" },
    warning: { ios: "exclamationmark.triangle.fill", android: "warning" },
    success: { ios: "checkmark.circle.fill", android: "check_circle" },
  } as const;
  const toneColor: Record<string, string> = { danger, warning, success };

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
    [
      "Sent to",
      r.otherOwners > 0
        ? `You and ${plural(r.otherOwners, "other Maker")}`
        : "Only you",
    ],
    ...(r.fileCount > 0
      ? ([["Files", plural(r.fileCount, "file")]] as [string, string][])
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

  const decision = open ? (
    <View className="gap-2">
      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        <Button
          variant="filled"
          modifiers={largeButton}
          onPress={() =>
            router.push({
              pathname: "/accept/[requestId]",
              params: { requestId: r.id },
            })
          }
        >
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            {r.models > 1 ? `Accept all ${r.models} models` : "Accept"}
          </Text>
        </Button>
      </Host>
      <Host
        matchContents={{ vertical: true }}
        seedColor={link}
        style={{ width: "100%" }}
      >
        <Button
          variant="outlined"
          modifiers={largeButton}
          disabled={isPending}
          onPress={() => run(decline, "Couldn't decline it. Try again.")}
        >
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            Decline
          </Text>
        </Button>
      </Host>
    </View>
  ) : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: `Request from ${r.customerArea}` }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <View className="gap-1 px-1">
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
            {r.title}
          </Typography.Heading>
          <Typography type="body-sm" color="muted">
            {`${plural(r.models, "model")} · ${plural(r.pieces, "piece")}`}
          </Typography>
        </View>

        <View className="gap-2">
          <ListGroup accessibilityLabel="Models">
            {r.lines.map((line, index) => {
              const check = checkText(line.check, !line.sizeMm);
              return (
                <Fragment key={line.id}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item>
                    <ListGroup.ItemPrefix>
                      <ModelTile
                        hex={line.colour.hex}
                        size={56}
                        kind={line.sourceUrl ? "link" : "file"}
                      />
                    </ListGroup.ItemPrefix>
                    <ListGroup.ItemContent className="gap-1">
                      {/* One model: the heading already names it */}
                      {r.models > 1 ? (
                        <ListGroup.ItemTitle>{line.name}</ListGroup.ItemTitle>
                      ) : null}
                      <ListGroup.ItemDescription
                        className={r.models > 1 ? undefined : "text-foreground"}
                      >
                        {`${materialName(line.material)} · ${line.colour.name} · ×${line.quantity}`}
                      </ListGroup.ItemDescription>
                      {line.sizeMm ||
                      line.grams !== undefined ||
                      line.minutes !== undefined ? (
                        <ListGroup.ItemDescription className="tabular-nums">
                          {[
                            line.sizeMm ? dimensions(line.sizeMm) : null,
                            line.grams !== undefined ? `${line.grams} g` : null,
                            line.minutes !== undefined
                              ? duration(line.minutes)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </ListGroup.ItemDescription>
                      ) : null}
                      <View className="flex-row items-center gap-2">
                        <SymbolView
                          name={
                            toneSymbol[check.tone as keyof typeof toneSymbol]
                          }
                          size={14}
                          tintColor={toneColor[check.tone]}
                        />
                        <Typography
                          type="body-sm"
                          className={`flex-1 ${toneClass[check.tone]}`}
                        >
                          {check.text}
                        </Typography>
                      </View>
                      {line.note ? (
                        <ListGroup.ItemDescription>
                          {`Customer's note: ${line.note}`}
                        </ListGroup.ItemDescription>
                      ) : null}
                      {line.sourceUrl ? (
                        <View className="items-start">
                          <Host
                            matchContents
                            seedColor={link}
                            accessible
                            accessibilityRole="link"
                            accessibilityLabel={`Open the page for ${line.name}`}
                          >
                            <Button
                              variant="text"
                              onPress={() =>
                                line.sourceUrl &&
                                openBrowserAsync(line.sourceUrl).catch(() =>
                                  toast.show({
                                    label: "Couldn't open the link",
                                  }),
                                )
                              }
                            >
                              <Text
                                textStyle={{ color: link }}
                                modifiers={tapTarget}
                              >
                                Open model page
                              </Text>
                            </Button>
                          </Host>
                        </View>
                      ) : null}
                    </ListGroup.ItemContent>
                  </ListGroup.Item>
                </Fragment>
              );
            })}
          </ListGroup>
          {r.grams !== undefined && r.minutes !== undefined ? (
            <View className="flex-row justify-between px-1">
              <Typography type="body-sm" color="muted">
                Filament and print time
              </Typography>
              <Typography type="body-sm" color="muted" className="tabular-nums">
                {`${r.grams} g · ${duration(r.minutes)}`}
              </Typography>
            </View>
          ) : null}
        </View>

        <ListGroup accessibilityLabel="About this request">
          {facts.map(([label, value], index) => (
            <Fragment key={label}>
              {index > 0 ? <Separator className="mx-4" /> : null}
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemDescription>{label}</ListGroup.ItemDescription>
                </ListGroup.ItemContent>
                <ListGroup.ItemSuffix className="max-w-[65%]">
                  <Typography type="body-sm" className="text-right">
                    {value}
                  </Typography>
                </ListGroup.ItemSuffix>
              </ListGroup.Item>
            </Fragment>
          ))}
        </ListGroup>

        {open && linked > 0 ? (
          <View className="flex-row gap-2 px-1">
            <SymbolView
              name={{ ios: "exclamationmark.triangle", android: "warning" }}
              size={18}
              tintColor={warning}
            />
            <Typography type="body-sm" color="muted" className="flex-1">
              Open each link and check the model fits your printer before you
              accept.
            </Typography>
          </View>
        ) : null}

        {open ? (
          <View className="gap-4">
            <Typography type="body-sm" color="muted" className="px-1">
              Accepting takes the whole request: one pickup, one chat. If one
              model doesn't suit you, decline and the customer's other Makers
              can still take it.
              {r.fileCount > 0
                ? " You get the files from the customer after you accept."
                : ""}
            </Typography>
            {decision}
          </View>
        ) : (
          <View className="gap-4">
            <Card>
              <Card.Body className="gap-1">
                <Card.Title>{closedTitle}</Card.Title>
                <Card.Description>{closedBody}</Card.Description>
              </Card.Body>
            </Card>
            {r.state === "declined" ? (
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <Button
                  variant="outlined"
                  modifiers={largeButton}
                  disabled={isPending}
                  onPress={() => run(undo, "Couldn't undo it. Try again.")}
                >
                  <Text style={{ width: "100%" }} modifiers={fullWidth}>
                    Undo decline
                  </Text>
                </Button>
              </Host>
            ) : null}
            {r.state === "accepted" ? (
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <Button
                  variant="filled"
                  modifiers={largeButton}
                  onPress={() =>
                    router.replace({
                      pathname: "/jobs/[jobId]",
                      params: { jobId: r.id },
                    })
                  }
                >
                  <Text style={{ width: "100%" }} modifiers={fullWidth}>
                    Open the job
                  </Text>
                </Button>
              </Host>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
