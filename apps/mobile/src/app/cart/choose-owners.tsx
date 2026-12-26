import { BottomSheet, Button, Column, Row, Spacer, Text } from "@expo/ui";
import {
  Text as ComposeText,
  SegmentedButton,
  SingleChoiceSegmentedButtonRow,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
import { Picker as SwiftPicker, Text as SwiftText } from "@expo/ui/swift-ui";
import {
  contentShape,
  controlSize,
  frame,
  pickerStyle,
  shapes,
  tag,
} from "@expo/ui/swift-ui/modifiers";
import { MenuToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { SetupFallback } from "@mobile/components/maker-setup";
import { ModelTile } from "@mobile/components/model-tile";
import { sizeMm } from "@mobile/data/account-items";
import { useCart } from "@mobile/data/cart";
import { colourOf, colours, MAX_OWNERS_FIRST_ROUND } from "@mobile/data/mock";
import { canCancel, plural, toOwner } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import { useProfile } from "@mobile/data/profile";
import type { Material, Owner } from "@mobile/data/types";
import {
  requestNotifications,
  useNotificationStatus,
} from "@mobile/lib/notifications";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { SERVICE_FEE_CENTS } from "@web/lib/data/pricing";
import type { PriceEstimate, ReleaseCause } from "@web/lib/data/types";
import { AppleMaps } from "expo-maps";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Avatar,
  Card,
  colorKit,
  ListGroup,
  Alert as Notice,
  PressableFeedback,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Large native control size for the filled primary buttons. */
const large = Platform.OS === "ios" ? [controlSize("large")] : [];

/** Height of the map, in points (h-72). */
const MAP_HEIGHT = 288;

/**
 * Centres the map on the makers' area circles and zooms to fit them all.
 * Takes at least one point.
 */
const fitCamera = (
  points: { latitude: number; longitude: number }[],
): { coordinates: { latitude: number; longitude: number }; zoom: number } => {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  // Pad for the circles' 550 m radius (about 0.005°) and some breathing room.
  const span = Math.max(maxLat - minLat, maxLng - minLng) + 0.02;
  // A 256pt tile spans 360° at zoom 0; fit the span into the map's height.
  const zoom = Math.min(15, Math.log2(((MAP_HEIGHT / 256) * 360) / span));
  return {
    coordinates: {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
    },
    zoom,
  };
};

/** "S$ 42.80": an estimate as the customer reads it. */
const dollars = (cents: number) => `S$ ${(cents / 100).toFixed(2)}`;

/** "About S$ 36–50": the range around an estimate, in whole dollars. */
const aboutRange = ({ lowCents, highCents }: PriceEstimate) =>
  `About S$ ${Math.floor(lowCents / 100)}–${Math.ceil(highCents / 100)}`;

/** A maker row's price line: the range, still measuring, or priced later. */
type RowPrice =
  | { state: "ready"; estimate: PriceEstimate }
  | { state: "measuring" }
  | { state: "later" };

const priceLabel = (price: RowPrice) =>
  price.state === "ready"
    ? aboutRange(price.estimate)
    : price.state === "measuring"
      ? "Working out a price"
      : "Price when they accept";

/** One maker in the picker: avatar leading, a checkmark trailing when picked. */
function MakerRow({
  owner,
  reason,
  price,
  isSelected = false,
  isDisabled = false,
  hint,
  onPress,
  onShowProfile,
}: {
  owner: Owner;
  /** The estimate line under the details. Nothing shows when unset. */
  price?: RowPrice;
  /** Why this maker can't be picked; locks the row. */
  reason?: string;
  isSelected?: boolean;
  isDisabled?: boolean;
  hint?: string;
  onPress?: () => void;
  /** Opens the maker's profile. Shows an info button when set. */
  onShowProfile?: () => void;
}) {
  const [link, accent, muted] = useThemeColor(["link", "accent", "muted"]);
  const name = owner.displayName ?? owner.name;
  const isLocked = reason !== undefined;
  const isOff = isLocked || isDisabled;
  return (
    <ListGroup.Item
      accessibilityRole="checkbox"
      accessibilityLabel={`${name}, ${owner.area}, ${owner.distance}, ${owner.printer}${price ? `, ${priceLabel(price)}` : ""}${isLocked ? `. Can’t pick: ${reason}` : ""}`}
      accessibilityHint={hint}
      accessibilityActions={
        onShowProfile ? [{ name: "profile", label: "View profile" }] : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "profile") onShowProfile?.();
      }}
      accessibilityState={{ checked: isSelected, disabled: isOff }}
      disabled={isOff}
      onPress={onPress}
      className={isOff ? "opacity-50" : undefined}
    >
      <ListGroup.ItemPrefix>
        <Avatar size="md" alt={name}>
          <Avatar.Fallback>{owner.initials}</Avatar.Fallback>
        </Avatar>
      </ListGroup.ItemPrefix>
      <ListGroup.ItemContent>
        <ListGroup.ItemTitle>{name}</ListGroup.ItemTitle>
        <ListGroup.ItemDescription>
          {owner.area} · {owner.distance} · {owner.printer}
        </ListGroup.ItemDescription>
        {price?.state === "ready" ? (
          <Typography
            weight="semibold"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {priceLabel(price)}
          </Typography>
        ) : price?.state === "measuring" ? (
          <View className="flex-row items-center gap-2">
            <ActivityIndicator size="small" />
            <ListGroup.ItemDescription>
              {priceLabel(price)}
            </ListGroup.ItemDescription>
          </View>
        ) : price ? (
          <ListGroup.ItemDescription>
            {priceLabel(price)}
          </ListGroup.ItemDescription>
        ) : null}
        {isLocked ? (
          <ListGroup.ItemDescription>
            Can’t pick: {reason}
          </ListGroup.ItemDescription>
        ) : null}
      </ListGroup.ItemContent>
      {onShowProfile ? (
        // VoiceOver reaches this through the row's "View profile" action.
        <PressableFeedback
          accessible={false}
          onPress={onShowProfile}
          // 44pt; Android's minimum touch target is 48dp.
          hitSlop={Platform.OS === "android" ? 2 : undefined}
          className="size-11 items-center justify-center"
        >
          <SymbolView
            name={{ ios: "info.circle", android: "info" }}
            size={22}
            tintColor={link}
            accessible={false}
          />
        </PressableFeedback>
      ) : null}
      {isLocked ? null : (
        <SymbolView
          name={
            isSelected
              ? { ios: "checkmark.circle.fill", android: "check_circle" }
              : { ios: "circle", android: "radio_button_unchecked" }
          }
          size={26}
          tintColor={isSelected ? accent : muted}
          accessible={false}
        />
      )}
    </ListGroup.Item>
  );
}

const materialId = (material: Material) =>
  material.toLowerCase() as "pla" | "petg" | "tpu";

/** "Jun Hao T." -> "Jun Hao": first names only in copy. */
const firstName = (name: string) => name.replace(/ \S+\.$/, "");

const joinNames = (names: string[]) =>
  names.join(", ").replace(/, ([^,]*)$/, " and $1");

/** How the order came back from the last Maker. */
const RELEASED: Record<
  ReleaseCause,
  {
    title: (maker: string) => string;
    detail: (maker: string, day: string) => string;
  }
> = {
  makerReleased: {
    title: (maker) => `${maker} can’t print it`,
    detail: (maker, day) =>
      `${maker} told us on ${day} that they can’t print it, so they aren’t listed.`,
  },
  priceDeclined: {
    title: (maker) => `You declined ${maker}’s price`,
    detail: (maker, day) =>
      `You declined ${maker}’s price on ${day}, so they aren’t listed.`,
  },
  notPaid: {
    title: () => "You didn’t pay in time",
    detail: (maker) =>
      `You didn’t pay ${maker} in time, so they aren’t listed.`,
  },
};

/** For a cause from a newer server that this version doesn't know. */
const RELEASED_OTHER: (typeof RELEASED)[ReleaseCause] = {
  title: () => "Your order came back to you",
  detail: (maker, day) =>
    `Your order came back from ${maker} on ${day}, so they aren’t listed.`,
};

export default function ChooseOwnersScreen() {
  const { orderId, pick, picked, pickedAt } = useLocalSearchParams<{
    orderId?: string;
    /** Set by the maker profile sheet: the maker to pick or untick. */
    pick?: string;
    picked?: "1" | "0";
    /** Changes on each tap in the sheet, so the same choice applies again. */
    pickedAt?: string;
  }>();
  const { lines, clear } = useCart();
  const {
    orders,
    isPending: ordersPending,
    send,
    resend,
    cancel,
  } = useOrders();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const {
    profile,
    isLoaded: isProfileLoaded,
    isError: isProfileError,
    isFetching: isProfileFetching,
    refetch: refetchProfile,
  } = useProfile();
  const [notificationStatus, setNotificationStatus] = useNotificationStatus();
  const [isPending, startTransition] = useTransition();
  const { toast } = useToast();
  const insets = useSafeAreaInsets();
  const [accent, muted, link, foreground, success, ink] = useThemeColor([
    "accent",
    "muted",
    "link",
    "default-foreground",
    "success",
    "foreground",
  ]);
  const order = orderId ? orders.find((o) => o.id === orderId) : undefined;
  const released =
    RELEASED[order?.releaseCause ?? "makerReleased"] ?? RELEASED_OTHER;
  // The cart as the API takes it: one line per model. Size and estimates go
  // only when known; a linked model sends its link for the maker to check.
  const requestLines = lines.map(({ model, ...line }) => ({
    name: model.name,
    material: materialId(line.material),
    colourId: line.colourId,
    quantity: line.qty,
    sizeMm: sizeMm(model.size),
    gramsEach: model.grams,
    minutesEach: model.minutes,
    file: line.file,
    sourceUrl: model.url,
    note: line.note,
  }));
  /** Gives the small text buttons a 44pt tap target. */
  const tapTarget =
    Platform.OS === "ios"
      ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
      : [];
  const [chosen, setChosen] = useState<string[]>([]);
  const maxOwners = order?.maxOwners ?? MAX_OWNERS_FIRST_ROUND;

  // A choice made in the maker profile sheet. The sheet only offers it for a
  // maker who can be picked, and the max still holds.
  useEffect(() => {
    if (!pick || !pickedAt) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- replaced by the open market
    setChosen((current) =>
      picked === "1"
        ? current.includes(pick) || current.length >= maxOwners
          ? current
          : [...current, pick]
        : current.filter((id) => id !== pick),
    );
  }, [pick, picked, pickedAt, maxOwners]);
  /** Snapshot shown after sending, so it survives the cart being cleared. */
  const [sent, setSent] = useState<{
    names: string[];
    code?: string;
  }>();

  const pickupPostalCode = profile?.postalCode ?? "";
  const makers = useQuery({
    ...trpc.makers.nearby.queryOptions(
      order
        ? { orderId: order.id, postalCode: pickupPostalCode }
        : { lines: requestLines, postalCode: pickupPostalCode },
    ),
    enabled:
      !sent &&
      !!profile &&
      (order ? true : !orderId && requestLines.length > 0),
    // While a file is still being measured, ask again until the prices are in.
    refetchInterval: (query) =>
      query.state.data?.estimateState === "measuring" ? 3000 : false,
  });
  // Makers who can no longer take the order drop out of the choice.
  const eligible = makers.data?.eligible;
  useEffect(() => {
    if (!eligible) return;
    const kept = chosen.filter((id) => eligible.some((m) => m.id === id));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- replaced by the open market
    if (kept.length < chosen.length) setChosen(kept);
  }, [eligible, chosen]);
  const estimateState = makers.data?.estimateState;
  const estimates = makers.data?.estimates ?? {};
  const [sortBy, setSortBy] = useState<"nearest" | "price">("nearest");
  const [isExplaining, setIsExplaining] = useState(false);

  // Once measuring ends, fetch the cart again so its lines carry the
  // measurements "How estimates work" shows.
  const lastEstimateState = useRef(estimateState);
  useEffect(() => {
    if (
      lastEstimateState.current === "measuring" &&
      estimateState !== "measuring"
    )
      queryClient.invalidateQueries({
        queryKey: trpc.customer.items.queryKey(),
      });
    lastEstimateState.current = estimateState;
  }, [estimateState, queryClient, trpc]);

  if (sent) {
    const goToOrder = () => {
      if (order) {
        router.dismissTo({
          pathname: "/orders/[orderId]",
          params: { orderId: order.id },
        });
        return;
      }
      // Pops the Cart sheet back to the tabs, then opens the order.
      router.dismissTo(
        sent.code
          ? { pathname: "/orders/[orderId]", params: { orderId: sent.code } }
          : "/orders",
      );
    };
    const goToOrders = () => {
      if (order) {
        router.dismissTo("/orders");
        return;
      }
      router.dismissTo("/orders");
    };
    const turnOnNotifications = () =>
      startTransition(async () => {
        try {
          const status = await requestNotifications();
          setNotificationStatus(status);
          if (status === "granted") toast.show({ label: "Notifications on" });
        } catch {
          // The order is sent either way; notifications can wait.
        }
        goToOrder();
      });
    const canAsk = notificationStatus === "undetermined";
    const isDenied = notificationStatus === "denied";

    return (
      <View
        className="flex-1 bg-background"
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 16 }}
      >
        <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
        <ScrollView contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center gap-4 p-4">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <SymbolView
                  name={{
                    ios: "checkmark.circle.fill",
                    android: "check_circle",
                  }}
                  size={28}
                  tintColor={success}
                />
              </EmptyState.Media>
              <EmptyState.Title accessibilityRole="header">
                Request sent
              </EmptyState.Title>
              <EmptyState.Description>
                {`${joinNames(sent.names)} ${sent.names.length === 1 ? "has" : "have"} 24 hours to accept. The first one who does prints your order.`}
              </EmptyState.Description>
              {sent.code ? (
                <Typography type="body-sm" color="muted">
                  Order{" "}
                  <Typography
                    type="body-sm"
                    weight="semibold"
                    className="font-mono"
                  >
                    {sent.code}
                  </Typography>
                </Typography>
              ) : null}
            </EmptyState.Header>
          </EmptyState>

          {canAsk || isDenied ? (
            <Card accessibilityLabel="Notifications">
              <Card.Body className="flex-row items-start gap-2">
                <SymbolView
                  name={{ ios: "bell", android: "notifications" }}
                  size={20}
                  tintColor={foreground}
                  accessible={false}
                />
                <View className="flex-1 gap-1">
                  <Typography weight="semibold">
                    Know when a Maker accepts
                  </Typography>
                  {isDenied ? (
                    <>
                      <Typography type="body-sm" color="muted">
                        Turn on notifications in Settings to hear when a Maker
                        accepts.
                      </Typography>
                      <Host
                        matchContents
                        seedColor={link}
                        accessible
                        accessibilityRole="button"
                        accessibilityLabel="Open Settings"
                      >
                        <Button
                          variant="text"
                          onPress={() => Linking.openSettings()}
                        >
                          <Text
                            textStyle={{ color: link }}
                            modifiers={tapTarget}
                          >
                            Open Settings
                          </Text>
                        </Button>
                      </Host>
                    </>
                  ) : (
                    <Typography type="body-sm" color="muted">
                      We’ll only notify you about this order: accepted, ready to
                      collect and new messages.
                    </Typography>
                  )}
                </View>
              </Card.Body>
            </Card>
          ) : null}
        </ScrollView>

        <View className="w-full max-w-2xl self-center gap-1 px-4 pt-4">
          <Host
            matchContents={{ vertical: true }}
            seedColor={accent}
            style={{ width: "100%" }}
          >
            <Button
              variant="filled"
              disabled={isPending}
              onPress={canAsk ? turnOnNotifications : goToOrder}
              modifiers={large}
            >
              <Text
                style={{ width: "100%" }}
                modifiers={
                  Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
                }
              >
                {canAsk ? "Turn on notifications" : "View order"}
              </Text>
            </Button>
          </Host>
          <Host
            matchContents={{ vertical: true }}
            seedColor={link}
            style={{ width: "100%", minHeight: 44 }}
            accessible
            accessibilityRole="button"
            accessibilityLabel={
              canAsk ? "Not now, go to Orders" : "Go to Orders"
            }
          >
            <Button variant="text" onPress={goToOrders}>
              <Text
                textStyle={{ color: link }}
                style={{ width: "100%" }}
                modifiers={
                  Platform.OS === "ios"
                    ? [
                        frame({ maxWidth: Infinity, minHeight: 44 }),
                        contentShape(shapes.rectangle()),
                      ]
                    : []
                }
              >
                {canAsk ? "Not now, go to Orders" : "Go to Orders"}
              </Text>
            </Button>
          </Host>
        </View>
      </View>
    );
  }

  // The Makers list's shape while the order or the Makers load.
  const loading = (label: string) => (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4"
    >
      <SkeletonGroup accessible accessibilityLabel={label} className="gap-4">
        <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
        <ListGroup>
          {[0, 1, 2].map((index) => (
            <Fragment key={index}>
              {index > 0 ? <Separator className="mx-4" /> : null}
              <ListGroup.Item>
                <ListGroup.ItemPrefix>
                  <SkeletonGroup.Item className="size-12 rounded-full" />
                </ListGroup.ItemPrefix>
                <ListGroup.ItemContent className="gap-2">
                  <SkeletonGroup.Item className="h-4 w-1/2 rounded-md" />
                  <SkeletonGroup.Item className="h-3 w-3/4 rounded-md" />
                  <SkeletonGroup.Item className="h-4 w-16 rounded-md" />
                </ListGroup.ItemContent>
              </ListGroup.Item>
            </Fragment>
          ))}
        </ListGroup>
      </SkeletonGroup>
    </ScrollView>
  );

  if (orderId && !order && ordersPending) {
    return loading("Loading your order");
  }

  if (orderId && !order) {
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
                name={{ ios: "shippingbox", android: "package_2" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Order not available
            </EmptyState.Title>
            <EmptyState.Description>
              It may have been cancelled. Your other orders are still in Orders.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  if (!profile && isProfileError) {
    return (
      <SetupFallback
        title="Couldn’t load your postal code"
        setup={{
          isPending: false,
          isFetching: isProfileFetching,
          refetch: refetchProfile,
        }}
      />
    );
  }
  if (!profile && !isProfileLoaded) return loading("Finding Makers near you");

  // Distance needs the pickup postal code before any Makers can be listed.
  if (!profile) {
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
                name={{ ios: "mappin.and.ellipse", android: "location_on" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Where will you collect?
            </EmptyState.Title>
            <EmptyState.Description>
              Add your postal code to see Makers nearest you. Makers see only
              your area until one accepts.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label="Add postal code"
                onPress={() => router.push("/postal-code")}
                modifiers={large}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  // A failed refetch keeps the Makers already listed.
  if (makers.error && !makers.data) {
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
                name={{ ios: "wifi.exclamationmark", android: "wifi_off" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Couldn’t find Makers
            </EmptyState.Title>
            <EmptyState.Description>
              Check your connection and try again.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label="Try again"
                disabled={makers.isFetching}
                onPress={() => makers.refetch()}
                modifiers={large}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  if (makers.isLoading) {
    return loading("Finding Makers near you");
  }

  const max = maxOwners;

  const items = order
    ? order.lines.map((line) => ({
        key: line.name,
        hex: line.hex,
        image: line.image,
        size: line.size,
        combo: `${line.material} ${line.colour}`,
        qty: line.qty,
      }))
    : lines.map((line) => {
        const colour = colourOf(line.colourId);
        return {
          key: line.modelId,
          hex: colour.hex,
          image: line.model.image,
          size: line.model.size,
          combo: `${line.material} ${colour.name}`,
          qty: line.qty,
        };
      });
  const pieces = items.reduce((sum, item) => sum + item.qty, 0);
  const combos = [...new Set(items.map((item) => item.combo))];
  // Longest side of the largest model, only when every size is known.
  const sizes = items.map((item) => sizeMm(item.size));
  const largest = sizes.every((size) => size !== undefined)
    ? Math.max(0, ...sizes.flatMap((size) => size ?? []))
    : 0;

  // The API leaves out makers asked before or who released this order.
  const nearestOwners = (makers.data?.eligible ?? []).map(toOwner);
  const canSortByPrice = estimateState === "ready";
  const isByPrice = canSortByPrice && sortBy === "price";
  // Lowest estimate first; makers without one go last, nearest first.
  const eligibleOwners = isByPrice
    ? [...nearestOwners].sort((a, b) => {
        const [x, y] = [estimates[a.id]?.cents, estimates[b.id]?.cents];
        if (x === undefined || y === undefined)
          return (x === undefined ? 1 : 0) - (y === undefined ? 1 : 0);
        return x - y;
      })
    : nearestOwners;
  const priceFor = (ownerId: string): RowPrice | undefined => {
    if (estimateState === "measuring") return { state: "measuring" };
    if (estimateState === "unavailable") return { state: "later" };
    const estimate = estimates[ownerId];
    return estimate ? { state: "ready", estimate } : undefined;
  };
  // The file that couldn't be measured, for the note above the list.
  const unmeasured = lines.find((l) => l.measure?.state === "failed")?.model
    .name;
  const ineligible = (makers.data?.ineligible ?? []).map(
    ({ maker, reason }) => ({ owner: toOwner(maker), reason }),
  );
  // Choosing again lists them inline; a new cart folds them away.
  const lockedOwners = order ? ineligible : [];
  const hiddenCount = order?.askedBefore?.length ?? 0;
  const ineligibleOwners = order ? [] : ineligible;
  const askedNames = joinNames(
    (order?.askedBefore ?? []).map(
      (asked) => asked.displayName ?? firstName(asked.name),
    ),
  );

  const count = chosen.length;
  const isFull = count >= max;

  const toggle = (ownerId: string) =>
    setChosen((current) =>
      current.includes(ownerId)
        ? current.filter((id) => id !== ownerId)
        : current.length < max && eligibleOwners.some((o) => o.id === ownerId)
          ? [...current, ownerId]
          : current,
    );

  const sendRequest = () =>
    startTransition(async () => {
      const names = chosen.flatMap((id) => {
        const owner = eligibleOwners.find((o) => o.id === id);
        return owner ? [owner.displayName ?? firstName(owner.name)] : [];
      });
      try {
        if (order) {
          await resend(order.id, chosen, profile.postalCode);
          setSent({ names, code: order.code });
          return;
        }
        const code = await send(requestLines, chosen, profile.postalCode);
        setSent({ names, code });
        clear();
      } catch (error) {
        // The store throws the server's own message as a plain error; a tRPC
        // error is a failed connection or a technical one.
        toast.show({
          label:
            error instanceof Error && !isTRPCClientError(error)
              ? error.message
              : "Couldn’t send your request. Try again.",
        });
        // A chosen Maker may have become unavailable.
        makers.refetch();
      }
    });

  const confirmCancel = (orderId: string) =>
    Alert.alert(
      "Cancel this order?",
      "Makers you asked won't see it any more.",
      [
        { text: "Keep order", style: "cancel" },
        {
          text: "Cancel order",
          style: "destructive",
          onPress: () =>
            cancel(orderId)
              .then(() => {
                router.dismissTo("/orders");
                toast.show({ label: "Order cancelled" });
              })
              .catch(() =>
                toast.show({ label: "Couldn’t cancel this order. Try again." }),
              ),
        },
      ],
    );

  const allModels = items.length === 2 ? "both" : <>all {items.length}</>;

  const tpuLine = order?.lines.find((line) => line.material === "TPU");
  const areaCenters = eligibleOwners.flatMap((owner) =>
    owner.areaCenter ? [owner.areaCenter] : [],
  );
  const camera = areaCenters.length > 0 ? fitCamera(areaCenters) : undefined;
  const hasMap = Platform.OS === "ios" && camera !== undefined;

  const postalCode = (
    <View className="flex-row flex-wrap items-center">
      <Typography
        type="body-sm"
        color="muted"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {profile
          ? `Nearest first, from ${profile.postalCode} · ${profile.area} · `
          : "Nearest first · "}
      </Typography>
      <Host
        matchContents
        seedColor={link}
        accessible
        accessibilityRole="button"
        accessibilityLabel={profile ? "Change postal code" : "Add postal code"}
      >
        <Button variant="text" onPress={() => router.push("/postal-code")}>
          <Text textStyle={{ color: link }} modifiers={tapTarget}>
            {profile ? "Change" : "Add postal code"}
          </Text>
        </Button>
      </Host>
    </View>
  );

  // Why no one can be picked, from the reasons the API gives each Maker.
  const reasons = [...new Set(ineligible.map(({ reason }) => reason))];
  // Set when the only Makers who can print it are further than they'll travel.
  const onlyBeyondKm = makers.data?.onlyBeyondKm;
  const noMakers = (
    <EmptyState>
      <EmptyState.Header>
        <EmptyState.Media variant="icon">
          <SymbolView
            name={{
              ios: "person.crop.circle.badge.xmark",
              android: "person_off",
            }}
            size={26}
            tintColor={muted}
          />
        </EmptyState.Media>
        <EmptyState.Title className="font-semibold">
          {onlyBeyondKm
            ? `No Makers within ${onlyBeyondKm} km can print this`
            : reasons.length > 0
              ? "No Maker nearby can print all of it"
              : "No Makers nearby right now"}
        </EmptyState.Title>
        <EmptyState.Description>
          {onlyBeyondKm
            ? "There are Makers further away who can. To see them, change how far you'll travel."
            : reasons.length > 0
              ? `${ineligible.length === 1 ? "The Maker" : `The ${ineligible.length} Makers`} near you can’t print everything:\n${reasons.map((reason) => `• ${reason}`).join("\n")}\n${order ? "Try another postal code to see other Makers." : "Change the material or colour in your cart, or try another postal code."}`
              : "No Makers near you are taking requests right now. Try another postal code, or check back later."}
        </EmptyState.Description>
      </EmptyState.Header>
      <EmptyState.Content className="items-center gap-2">
        {onlyBeyondKm ? (
          <Host matchContents seedColor={accent}>
            <Button
              variant="filled"
              label="Change distance"
              onPress={() =>
                router.push("/settings/ordering", { withAnchor: true })
              }
              modifiers={large}
            />
          </Host>
        ) : order ? null : (
          <Host matchContents seedColor={accent}>
            <Button
              variant="filled"
              label="Edit cart"
              onPress={() => router.dismissTo("/cart")}
              modifiers={large}
            />
          </Host>
        )}
        <Host matchContents seedColor={order && !onlyBeyondKm ? accent : link}>
          <Button
            variant={order && !onlyBeyondKm ? "filled" : "text"}
            label="Change postal code"
            onPress={() => router.push("/postal-code")}
            modifiers={order && !onlyBeyondKm ? large : undefined}
          />
        </Host>
      </EmptyState.Content>
    </EmptyState>
  );

  const map = hasMap ? (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Map of Makers near you. Circles show each Maker's area, not their home. Choose Makers from the list below."
      className="border-b border-border"
      style={{ height: MAP_HEIGHT }}
    >
      <AppleMaps.View
        style={{ flex: 1 }}
        cameraPosition={camera}
        uiSettings={{
          compassEnabled: false,
          myLocationButtonEnabled: false,
          scaleBarEnabled: false,
          togglePitchEnabled: false,
        }}
        properties={{
          pointsOfInterest: { including: [] },
          selectionEnabled: false,
        }}
        circles={eligibleOwners.flatMap((owner) => {
          if (!owner.areaCenter) return [];
          const isSelected = chosen.includes(owner.id);
          const tone = isSelected ? accent : muted;
          return [
            {
              id: owner.id,
              center: owner.areaCenter,
              radius: 550,
              color: colorKit.setAlpha(tone, isSelected ? 0.16 : 0.06).hex(),
              lineColor: colorKit.setAlpha(tone, isSelected ? 0.6 : 0.35).hex(),
              lineWidth: isSelected ? 2 : 1,
            },
          ];
        })}
        markers={eligibleOwners.flatMap((owner) =>
          owner.areaCenter
            ? [
                {
                  id: owner.id,
                  coordinates: owner.areaCenter,
                  monogram: owner.initials,
                  title: `${owner.displayName ?? firstName(owner.name)}, ${owner.area}`,
                  tintColor: chosen.includes(owner.id) ? accent : muted,
                },
              ]
            : [],
        )}
        onMarkerClick={(marker) => {
          if (marker.id) toggle(marker.id);
        }}
        onCircleClick={(circle) => {
          if (circle.id) toggle(circle.id);
        }}
      />
    </View>
  ) : null;

  const sortOptions = [
    { id: "nearest", label: "Nearest" },
    { id: "price", label: "Lowest price" },
  ] as const;
  const sortControl = canSortByPrice ? (
    <Host
      matchContents={{ vertical: true }}
      seedColor={accent}
      style={{ width: "100%" }}
    >
      {Platform.OS === "ios" ? (
        <SwiftPicker
          label="Sort Makers"
          selection={sortBy}
          onSelectionChange={(value: "nearest" | "price") => setSortBy(value)}
          modifiers={[pickerStyle("segmented")]}
        >
          {sortOptions.map((option) => (
            <SwiftText key={option.id} modifiers={[tag(option.id)]}>
              {option.label}
            </SwiftText>
          ))}
        </SwiftPicker>
      ) : (
        <SingleChoiceSegmentedButtonRow modifiers={[fillMaxWidth()]}>
          {sortOptions.map((option) => (
            <SegmentedButton
              key={option.id}
              selected={sortBy === option.id}
              onClick={() => setSortBy(option.id)}
            >
              <SegmentedButton.Label>
                <ComposeText>{option.label}</ComposeText>
              </SegmentedButton.Label>
            </SegmentedButton>
          ))}
        </SingleChoiceSegmentedButtonRow>
      )}
    </Host>
  ) : null;

  // "How estimates work": what was measured, for the cart being sent.
  const measures = order
    ? []
    : lines.flatMap((line) =>
        line.measure?.state === "done"
          ? [{ ...line.measure, qty: line.qty }]
          : [],
      );
  const isMeasured = measures.length > 0 && measures.length === lines.length;
  const grams = Math.round(
    measures.reduce((sum, m) => sum + m.gramsEach * m.qty, 0),
  );
  const minutes = measures.reduce((sum, m) => sum + m.minutesEach * m.qty, 0);
  const hours = Math.round(minutes / 60);
  const facts: [string, string][] = isMeasured
    ? [
        ["Models", `${items.length}, with ${plural(pieces, "piece")}`],
        ["Filament", `about ${grams} g`],
        [
          "Printing time",
          hours >= 1
            ? `about ${plural(hours, "hour")}`
            : `about ${Math.max(1, Math.round(minutes))} minutes`,
        ],
      ]
    : [];
  // With one Maker picked, the sheet is about their estimate.
  const pickedOwner =
    chosen.length === 1
      ? eligibleOwners.find((o) => o.id === chosen[0])
      : undefined;
  const pickedEstimate = pickedOwner ? estimates[pickedOwner.id] : undefined;
  const pickedName = pickedOwner
    ? (pickedOwner.displayName ?? firstName(pickedOwner.name))
    : undefined;
  const fee = dollars(SERVICE_FEE_CENTS);
  const sheetText = { color: ink, fontSize: 17 } as const;
  const explainer = (
    // Android ignores pointerEvents on a Host, so without this View the closed
    // sheet takes every tap meant for the Makers under it.
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Host seedColor={accent} style={StyleSheet.absoluteFill}>
        <BottomSheet
          isPresented={isExplaining}
          onDismiss={() => setIsExplaining(false)}
          contentPadding={{ top: 24, bottom: 16, left: 16, right: 16 }}
        >
          <Column spacing={16}>
            <Column spacing={8}>
              <Text textStyle={{ color: muted, fontSize: 15 }}>
                How estimates work
              </Text>
              <Text textStyle={{ color: ink, fontSize: 22, fontWeight: "700" }}>
                {pickedName && pickedEstimate
                  ? `${aboutRange(pickedEstimate)} with ${pickedName}`
                  : "An estimate from each Maker"}
              </Text>
            </Column>
            {facts.length > 0 ? (
              <Column spacing={8}>
                <Text textStyle={sheetText}>
                  We measured the models in your cart:
                </Text>
                {facts.map(([label, value]) => (
                  <Row key={label}>
                    <Text textStyle={{ color: muted, fontSize: 17 }}>
                      {label}
                    </Text>
                    <Spacer />
                    <Text textStyle={{ ...sheetText, fontWeight: "600" }}>
                      {value}
                    </Text>
                  </Row>
                ))}
              </Column>
            ) : null}
            <Text textStyle={sheetText}>
              {pickedName && pickedEstimate
                ? `${pickedName}’s prices turn that into about ${dollars(pickedEstimate.cents)}. A print can take a little more or less than we measure, so we show a range around it.`
                : "Each Maker’s own prices turn that into an estimate. A print can take a little more or less than we measure, so we show a range around it."}
            </Text>
            <Text textStyle={sheetText}>
              {pickedName
                ? `${pickedName} confirms the exact total when accepting. You pay only after you’ve seen it, plus Tinkroo’s ${fee} service fee.`
                : `The Maker who accepts confirms the exact total. You pay only after you’ve seen it, plus Tinkroo’s ${fee} service fee.`}
            </Text>
            <Button
              variant="filled"
              onPress={() => setIsExplaining(false)}
              modifiers={large}
            >
              <Text
                modifiers={
                  Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
                }
              >
                Got it
              </Text>
            </Button>
          </Column>
        </BottomSheet>
      </Host>
    </View>
  );

  return (
    <View className="flex-1 bg-background">
      {order && canCancel(order) ? (
        <MenuToolbar
          accessibilityLabel="Order actions"
          items={[
            {
              label: "Cancel order",
              icon: "xmark.circle",
              destructive: true,
              onPress: () => confirmCancel(order.id),
            },
          ]}
        />
      ) : null}
      {map}
      <ScrollView
        contentInsetAdjustmentBehavior={hasMap ? "never" : "automatic"}
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-4"
      >
        {order ? (
          <View className="gap-1">
            <Stack.Screen
              options={{
                title: order.code,
                headerTitleStyle: { fontFamily: "GeistMono_400Regular" },
              }}
            />
            <Typography type="body-sm" color="muted">
              {order.status === "released"
                ? released.title(order.releasedBy ?? "Your Maker")
                : "No Maker accepted"}
            </Typography>
            <Typography.Heading type="h4">Choose new Makers</Typography.Heading>
            <Typography.Paragraph color="muted">
              {order.title}
            </Typography.Paragraph>
          </View>
        ) : (
          <Typography.Paragraph color="muted">
            Pick up to {MAX_OWNERS_FIRST_ROUND}. The first to accept prints your
            order.
            {hasMap ? " Circles show each Maker's area, never their home." : ""}
          </Typography.Paragraph>
        )}

        {order ? (
          <Card accessibilityLabel="Order summary">
            <Card.Body className="gap-4">
              <View className="flex-row items-center gap-2">
                <ModelTile
                  image={items[0]?.image}
                  hex={items[0]?.hex ?? colours[0].hex}
                  size={40}
                />
                <View className="flex-1">
                  <Typography weight="medium">
                    {items.length} models · {pieces} pieces
                  </Typography>
                  <Typography type="body-xs" color="muted">
                    {combos.join(", ")}
                    {largest > 0 ? ` · largest ${largest} mm` : ""}
                  </Typography>
                </View>
              </View>
              <Separator />
              {order.status === "released" ? (
                <Typography type="body-sm">
                  {released.detail(
                    order.releasedBy ?? "Your Maker",
                    order.releasedAt?.split(",")[0] ?? "",
                  )}{" "}
                  Your files and options are unchanged.
                </Typography>
              ) : (
                <View className="gap-1">
                  <Typography weight="medium">
                    No one accepted in 24 h
                  </Typography>
                  <Typography type="body-sm">
                    Your request to {askedNames} ended on {order.expiredAt}.
                    Your cart of {items.length} models and their options are
                    saved. Choose Makers again to send it out.
                  </Typography>
                </View>
              )}
            </Card.Body>
          </Card>
        ) : null}

        <View className="gap-4">
          {order ? (
            <View className="gap-1">
              <Typography.Heading type="h5">
                Choose up to {max} Makers
              </Typography.Heading>
              {postalCode}
              {hiddenCount > 0 ? (
                <View className="flex-row items-center gap-1">
                  <SymbolView
                    name={{ ios: "eye.slash", android: "visibility_off" }}
                    size={14}
                    tintColor={muted}
                    accessible={false}
                  />
                  <Typography type="body-sm" color="muted">
                    {hiddenCount} {hiddenCount === 1 ? "Maker" : "Makers"} you
                    asked before {hiddenCount === 1 ? "is" : "are"} hidden
                  </Typography>
                </View>
              ) : null}
            </View>
          ) : null}

          {sortControl}
          {estimateState === "unavailable" ? (
            <Notice status="default">
              <Notice.Indicator />
              <Notice.Content>
                <Notice.Description>
                  {`We couldn’t measure ${unmeasured ?? "one of your models"}, so Makers will price your order when they accept. You can still send the request.`}
                </Notice.Description>
              </Notice.Content>
            </Notice>
          ) : null}
          {eligibleOwners.length === 0 ? noMakers : null}
          {eligibleOwners.length > 0 || lockedOwners.length > 0 ? (
            <ListGroup
              accessibilityLabel={`Makers who can print all ${pieces} items, ${isByPrice ? "lowest estimate first" : "nearest first"}`}
            >
              {eligibleOwners.map((owner, index) => {
                const isSelected = chosen.includes(owner.id);
                const isDisabled = !isSelected && isFull;
                return (
                  <Fragment key={owner.id}>
                    {index > 0 ? <Separator className="mx-4" /> : null}
                    <MakerRow
                      owner={owner}
                      price={priceFor(owner.id)}
                      isSelected={isSelected}
                      isDisabled={isDisabled}
                      hint={
                        isDisabled
                          ? `You can pick up to ${max}. Untick one to swap.`
                          : undefined
                      }
                      onPress={() => toggle(owner.id)}
                      onShowProfile={
                        order
                          ? undefined
                          : () =>
                              router.push({
                                pathname: "/cart/maker/[makerId]",
                                params: {
                                  makerId: owner.id,
                                  state: isSelected
                                    ? "picked"
                                    : isDisabled
                                      ? "full"
                                      : "open",
                                },
                              })
                      }
                    />
                  </Fragment>
                );
              })}
              {lockedOwners.map(({ owner, reason }, index) => (
                <Fragment key={owner.id}>
                  {eligibleOwners.length > 0 || index > 0 ? (
                    <Separator className="mx-4" />
                  ) : null}
                  <MakerRow owner={owner} reason={reason} />
                </Fragment>
              ))}
            </ListGroup>
          ) : null}

          {order ? (
            <Typography type="body-xs" color="muted">
              Only Makers who can print {allModels} models
              {tpuLine
                ? `, including the TPU ${tpuLine.name.split(" ").at(-1)?.toLowerCase()},`
                : ""}{" "}
              can be chosen.
            </Typography>
          ) : ineligibleOwners.length > 0 ? (
            <View className="gap-2">
              <Typography type="body-sm" color="muted">
                {ineligibleOwners.length} more nearby can’t print everything
              </Typography>
              <ListGroup accessibilityLabel="Makers nearby who can't print everything">
                {ineligibleOwners.map(({ owner, reason }, index) => (
                  <Fragment key={owner.id}>
                    {index > 0 ? <Separator className="mx-4" /> : null}
                    <MakerRow
                      owner={owner}
                      reason={reason}
                      onShowProfile={() =>
                        router.push({
                          pathname: "/cart/maker/[makerId]",
                          params: { makerId: owner.id, state: "locked" },
                        })
                      }
                    />
                  </Fragment>
                ))}
              </ListGroup>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        className="gap-2 border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        {estimateState === "ready" || estimateState === "measuring" ? (
          <View className="w-full max-w-2xl flex-row flex-wrap items-center self-center">
            <Typography type="body-xs" color="muted">
              Estimates from each Maker’s prices. They confirm the total before
              you pay.{" "}
            </Typography>
            <Host
              matchContents
              seedColor={link}
              accessible
              accessibilityRole="button"
              accessibilityLabel="How estimates work"
            >
              <Button variant="text" onPress={() => setIsExplaining(true)}>
                <Text textStyle={{ color: link }} modifiers={tapTarget}>
                  How estimates work
                </Text>
              </Button>
            </Host>
          </View>
        ) : null}
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%", maxWidth: 640, alignSelf: "center" }}
        >
          <Button
            variant="filled"
            disabled={count === 0 || isPending}
            onPress={sendRequest}
            modifiers={large}
          >
            <Text
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
              }
            >
              {count === 0
                ? "Pick at least 1 Maker"
                : `Send request to ${count} ${count === 1 ? "Maker" : "Makers"}${count === max ? " (max)" : ""}`}
            </Text>
          </Button>
        </Host>
      </View>
      {explainer}
    </View>
  );
}
