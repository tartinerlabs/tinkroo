import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { MenuToolbar } from "@mobile/components/header-actions";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { StatusChip } from "@mobile/components/status-chip";
import { MAX_OWNERS_AGAIN } from "@mobile/data/mock";
import { firstName } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import type { OrderStatus } from "@mobile/data/types";
import { useOpenReceipt } from "@mobile/lib/use-open-receipt";
import { useToast } from "@mobile/lib/use-toast";
import type { ReleaseCause } from "@web/lib/data/types";
import { formatMinutes } from "@web/lib/format";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Avatar,
  Card,
  Chip,
  ListGroup,
  Separator,
  SkeletonGroup,
  Surface,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState, ProgressBar, Timeline } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import {
  Alert,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Steps: Requested, Accepted, Paid, Printing, Ready, Collected.
const currentStep: Record<OrderStatus, number> = {
  requested: 0,
  expired: 0,
  released: 0,
  accepted: 1,
  printing: 3,
  ready: 4,
  collected: 5,
};

/** Length of a request's window, in hours, for the expiry bar. */
const REQUEST_WINDOW_HOURS = 24;

const plural = (count: number, word: string) =>
  `${word}${count === 1 ? "" : "s"}`;

const fullWidth = Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : [];
/** Every filled primary button uses the large system size. */
const large = Platform.OS === "ios" ? [controlSize("large")] : [];

/** Statuses where the customer can still cancel the order. */
const cancellable: OrderStatus[] = ["requested", "expired", "released"];

/** How the order came back from the last Maker, for the card and the next round. */
const RELEASED: Record<
  ReleaseCause,
  (maker: string) => { title: string; detail: string; sentAfter: string }
> = {
  makerReleased: (maker) => ({
    title: `${maker} can’t print your order`,
    detail: `${maker} couldn’t finish it and handed the whole order back`,
    sentAfter: `${maker} couldn’t print it`,
  }),
  priceDeclined: (maker) => ({
    title: `You declined ${maker}’s price`,
    detail: "Your order came back to you",
    sentAfter: `you declined ${maker}’s price`,
  }),
  notPaid: () => ({
    title: "You didn’t pay in 24 hours",
    detail: "Your order came back to you",
    sentAfter: "the time to pay ended",
  }),
};

/** For a cause from a newer server that this version doesn't know. */
const RELEASED_OTHER = {
  title: "Your order came back to you",
  detail: "Your order came back to you",
  sentAfter: "your order came back to you",
};

export default function OrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const openReceipt = useOpenReceipt();
  const { toast } = useToast();
  const accent = useThemeColor("accent");
  const mutedColor = useThemeColor("muted");
  const linkColor = useThemeColor("link");
  const successColor = useThemeColor("success");
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const store = useOrders();
  const {
    orders,
    error,
    refetch,
    refetchOnFocus,
    cancel,
    confirmCollected,
    reorder,
    declinePrice,
  } = store;
  const order = orders.find((o) => o.id === orderId);
  const [isPending, startTransition] = useTransition();
  useFocusEffect(refetchOnFocus);
  const refresh = () =>
    startTransition(async () => {
      const { isError } = await refetch();
      if (isError)
        toast.show({
          label: "Couldn't refresh. Try again.",
        });
    });

  if (!order && store.isPending) {
    return (
      <View className="flex-1 bg-background">
        <Stack.Screen options={{ title: "Order" }} />
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          className="flex-1"
          contentContainerClassName="w-full max-w-2xl self-center p-4"
        >
          <SkeletonGroup
            accessible
            accessibilityLabel="Loading order"
            className="gap-4"
          >
            <View className="items-start gap-2">
              <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
              <SkeletonGroup.Item className="h-8 w-3/4 rounded-md" />
              <SkeletonGroup.Item className="h-4 w-1/2 rounded-md" />
            </View>
            <View className="gap-2">
              <SkeletonGroup.Item className="mx-1 h-6 w-32 rounded-md" />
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
                      </ListGroup.ItemContent>
                    </ListGroup.Item>
                  </Fragment>
                ))}
              </ListGroup>
            </View>
          </SkeletonGroup>
        </ScrollView>
      </View>
    );
  }

  if (!order) {
    const loggedOut = error?.code === "UNAUTHORIZED";
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
      >
        <Stack.Screen options={{ title: "Order" }} />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={
                  loggedOut
                    ? { ios: "person.crop.circle", android: "account_circle" }
                    : error
                      ? { ios: "wifi.exclamationmark", android: "wifi_off" }
                      : { ios: "shippingbox", android: "package_2" }
                }
                size={24}
                tintColor={mutedColor}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {loggedOut
                ? "Log in to see this order"
                : error
                  ? "Couldn't load this order"
                  : "Order not found"}
            </EmptyState.Title>
            <EmptyState.Description>
              {loggedOut
                ? "Your orders and chats with Makers are kept with your account."
                : error
                  ? "Check your connection and try again."
                  : "This order was cancelled or is no longer available."}
            </EmptyState.Description>
          </EmptyState.Header>
          {error ? (
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant="filled"
                  label={loggedOut ? "Log in" : "Try again"}
                  onPress={loggedOut ? () => router.push("/login") : refetch}
                  modifiers={large}
                />
              </Host>
            </EmptyState.Content>
          ) : null}
        </EmptyState>
      </ScrollView>
    );
  }

  const confirmCancel = () =>
    Alert.alert(
      "Cancel this order?",
      "Makers you asked won't see it any more.",
      [
        { text: "Keep order", style: "cancel" },
        {
          text: "Cancel order",
          style: "destructive",
          onPress: () =>
            cancel(order.id)
              .then(() => {
                router.back();
                toast.show({ label: "Order cancelled" });
              })
              .catch(() =>
                toast.show({ label: "Couldn't cancel the order. Try again." }),
              ),
        },
      ],
    );

  const chooseOwnersAgain = () =>
    router.push({
      pathname: "/orders/choose-owners",
      params: { orderId: order.id },
    });

  const openChat = () =>
    router.push({
      pathname: "/orders/chat/[orderId]",
      params: { orderId: order.id },
    });

  const addToCartAgain = () => {
    const added = reorder(order.id);
    const total = order.lines.length;
    // Files aren't kept with a past order, so they are always needed again.
    if (added === 0) {
      toast.show({
        label: "We couldn't add these models",
        description: "Add the model files again to order them.",
      });
      return;
    }
    toast.show({
      label:
        added < total
          ? `Added ${added} of ${total} models`
          : "Added to your cart",
      description: "Add the model files again before you send your request.",
    });
    router.push("/cart");
  };

  const models = order.lines.length;
  const pieces = order.lines.reduce((sum, line) => sum + line.qty, 0);
  const materials = [...new Set(order.lines.map((line) => line.material))].join(
    " and ",
  );
  // Timelines after an expiry or release have two extra steps before "Accepted".
  // A paid order that isn't printing yet has "Paid" done and is at "Printing",
  // as on the web.
  // A status this version doesn't know is at the last step that has a date.
  const step =
    order.status in currentStep
      ? currentStep[order.status] +
        (order.status === "accepted" && order.payment ? 2 : 0) +
        Math.max(0, order.timeline.length - 6)
      : order.timeline.findLastIndex((item) => item.date);
  const owner = order.owner;
  const ownerFirstName = owner && firstName(owner.name);
  // The postal code is only shown once a maker has accepted.
  const hasPickup =
    owner &&
    order.pickup &&
    ["accepted", "printing", "ready"].includes(order.status);
  const ready = order.status === "ready";
  const hoursLeft = Number.parseInt(order.expiresIn ?? "0", 10);
  const round = order.round ?? 1;
  const released =
    order.releaseCause && order.releasedBy
      ? (RELEASED[order.releaseCause]?.(order.releasedBy) ?? RELEASED_OTHER)
      : undefined;
  const askedNames = (order.askedBefore ?? []).map((asked) =>
    firstName(asked.name),
  );
  const askedList =
    askedNames.length > 1
      ? `${askedNames.slice(0, -1).join(", ")} and ${askedNames.at(-1)}`
      : askedNames.join("");
  const collected = order.status === "collected";
  const maxOwners = order.maxOwners ?? MAX_OWNERS_AGAIN;
  const allModels =
    models === 1 ? "the" : models === 2 ? "both" : `all ${models}`;
  const chatDeleted = order.chat?.state === "deleted";
  // Missing for a moment after a cold start: it isn't kept on this phone.
  const mapsQuery = owner?.postalCode ? `Singapore ${owner.postalCode}` : "";
  const openMaps = () =>
    Linking.openURL(
      Platform.OS === "android"
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`
        : `https://maps.apple.com/?q=${encodeURIComponent(mapsQuery)}`,
    ).catch(() => toast.show({ label: "Couldn't open Maps" }));
  const pickupCodeLabel = order.pickup?.collectionCode
    ? `Pickup code ${order.pickup.collectionCode.split("").join(" ")}`
    : "";
  const openRate = () =>
    router.push({ pathname: "/rate/[orderId]", params: { orderId: order.id } });
  const openReschedule = () =>
    router.push({
      pathname: "/orders/reschedule/[orderId]",
      params: { orderId: order.id },
    });
  const openPay = () =>
    router.push({ pathname: "/pay/[orderId]", params: { orderId: order.id } });
  const openReport = () =>
    router.push({
      pathname: "/report/[orderId]",
      params: { orderId: order.id },
    });
  const confirmDecline = () =>
    Alert.alert(
      `Decline ${ownerFirstName}’s price?`,
      "Your order goes back to you, and you can choose other Makers.",
      [
        { text: "Keep", style: "cancel" },
        {
          text: "Decline",
          style: "destructive",
          onPress: () =>
            declinePrice(order.id)
              .then(chooseOwnersAgain)
              .catch(() =>
                toast.show({ label: "Couldn’t decline. Try again." }),
              ),
        },
      ],
    );
  const canReport =
    !!order.payment &&
    !order.report &&
    ["accepted", "printing", "ready", "collected"].includes(order.status);
  const collect = () =>
    Alert.alert(
      "Collected every piece?",
      "Only confirm once you've checked every piece. Something wrong? Report a problem instead.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Yes, I have them",
          onPress: () =>
            confirmCollected(order.id)
              .then(() => {
                toast.show({ label: "Marked as collected" });
                openRate();
              })
              .catch(() =>
                toast.show({
                  label: "Couldn't mark the order as collected. Try again.",
                }),
              ),
        },
      ],
    );

  // Accepted with a price, not paid yet (PriceQuote board).
  const awaiting = order.awaitingPayment && !!order.price;
  // Paid or accepted, until it's ready (NewPaid board). The pickup code shows at ready.
  const inProgress =
    !awaiting &&
    !!owner &&
    (order.status === "accepted" || order.status === "printing");
  // The order's own header with its title and summary, for the other statuses.
  const plainHeader = !awaiting && !inProgress && !(ready && owner);

  const progress = collected ? null : (
    <View className="gap-2">
      <Typography.Heading type="h5" accessibilityRole="header" className="px-1">
        Progress
      </Typography.Heading>
      <Timeline size="sm" density="compact">
        {order.timeline.map((item, index) => {
          const done = index < step;
          const current = index === step;
          const expects =
            !item.date && item.label === "Ready to collect" && order.readyBy
              ? `${ownerFirstName} expects ${order.readyBy}`
              : undefined;
          return (
            <Timeline.Item
              key={item.label}
              status={done ? "success" : current ? "current" : "muted"}
            >
              <Timeline.Rail />
              <Timeline.Content accessibilityState={{ selected: current }}>
                <Timeline.Title
                  className={done || current ? undefined : "text-muted"}
                >
                  {item.label}
                </Timeline.Title>
                {item.date || expects ? (
                  <Timeline.Description>
                    {item.date ?? expects}
                  </Timeline.Description>
                ) : null}
              </Timeline.Content>
            </Timeline.Item>
          );
        })}
      </Timeline>
    </View>
  );

  const footer = awaiting ? (
    <View className="gap-2">
      <Host
        matchContents={{ vertical: true }}
        seedColor={accent}
        style={{ width: "100%" }}
      >
        <Button variant="filled" onPress={openPay} modifiers={large}>
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            {`Pay ${order.total}`}
          </Text>
        </Button>
      </Host>
      <Host
        matchContents={{ vertical: true }}
        seedColor={linkColor}
        style={{ width: "100%" }}
      >
        <Button variant="outlined" onPress={confirmDecline} modifiers={large}>
          <Text style={{ width: "100%" }} modifiers={fullWidth}>
            Decline and choose another Maker
          </Text>
        </Button>
      </Host>
    </View>
  ) : hasPickup && ready && !order.handedOver ? (
    <Typography.Paragraph type="body-sm" color="muted" align="center">
      Give {ownerFirstName} your pickup code when you collect. Once they enter
      it, you can confirm here that you have everything.
    </Typography.Paragraph>
  ) : hasPickup && ready ? (
    <Host
      matchContents={{ vertical: true }}
      seedColor={accent}
      style={{ width: "100%" }}
    >
      <Button variant="filled" onPress={collect} modifiers={large}>
        <Text style={{ width: "100%" }} modifiers={fullWidth}>
          I’ve collected everything
        </Text>
      </Button>
    </Host>
  ) : null;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: order.code,
          headerTitleStyle: { fontFamily: "GeistMono_400Regular" },
        }}
      />
      {cancellable.includes(order.status) ? (
        <MenuToolbar
          accessibilityLabel="More"
          items={[
            {
              label: "Cancel order",
              icon: "xmark.circle",
              destructive: true,
              onPress: confirmCancel,
            },
          ]}
        />
      ) : null}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-4"
        refreshControl={
          <RefreshControl
            refreshing={isPending}
            onRefresh={refresh}
            tintColor={accent}
            colors={[accent]}
          />
        }
      >
        {plainHeader ? (
          <View className="items-start gap-2">
            <StatusChip
              status={order.status}
              awaitingPayment={order.awaitingPayment}
            />
            <Typography.Heading type="h3" accessibilityRole="header">
              {order.title}
            </Typography.Heading>
            <Typography.Paragraph color="muted">
              {models} {plural(models, "model")} · {pieces}{" "}
              {plural(pieces, "piece")} · {materials}
            </Typography.Paragraph>
          </View>
        ) : null}

        {awaiting ? (
          <View className="gap-1">
            <View className="items-start">
              <StatusChip status={order.status} awaitingPayment />
            </View>
            <Typography.Heading type="h3" accessibilityRole="header">
              {order.readyBy
                ? `${ownerFirstName} can have it ready by ${order.readyBy}`
                : `${ownerFirstName} accepted your order`}
            </Typography.Heading>
          </View>
        ) : null}

        {inProgress ? (
          <View className="gap-1">
            {order.payment ? (
              <View className="flex-row items-center gap-2">
                <SymbolView
                  name={{
                    ios: "checkmark.circle.fill",
                    android: "check_circle",
                  }}
                  size={16}
                  tintColor={successColor}
                />
                <Typography
                  type="body-sm"
                  weight="semibold"
                  className="text-success"
                >
                  Paid {order.payment.total}
                </Typography>
              </View>
            ) : (
              <View className="items-start">
                <StatusChip status={order.status} />
              </View>
            )}
            <Typography.Heading type="h3" accessibilityRole="header">
              {order.status === "printing"
                ? `${ownerFirstName} is printing your order`
                : order.payment
                  ? `${ownerFirstName} starts printing next`
                  : `${ownerFirstName} accepted your order`}
            </Typography.Heading>
            <Typography.Paragraph type="body-sm" color="muted">
              We’ll tell you when it’s ready to collect. Your pickup code shows
              up then.
            </Typography.Paragraph>
          </View>
        ) : null}

        {ready && owner ? (
          <View className="gap-1">
            <View className="items-start">
              <StatusChip status={order.status} />
            </View>
            <Typography.Heading type="h3" accessibilityRole="header">
              Your prints are ready in {owner.area}
            </Typography.Heading>
            {order.pickup?.window ? (
              <Typography.Paragraph type="body-sm" color="muted">
                {ownerFirstName} will be home {order.pickup.window}
              </Typography.Paragraph>
            ) : null}
            {order.pickup ? (
              <Card className="mt-2">
                <Card.Body className="flex-row items-center justify-between gap-2">
                  <Typography type="body-sm" color="muted" className="flex-1">
                    Show this pickup code
                  </Typography>
                  {order.pickup.collectionCode ? (
                    <Typography
                      type="h3"
                      className="font-mono font-normal tracking-widest"
                      accessibilityLabel={pickupCodeLabel}
                      selectable
                    >
                      {order.pickup.collectionCode}
                    </Typography>
                  ) : (
                    // Like the postal code, it isn't kept on this phone.
                    <Typography type="body-sm" color="muted">
                      {store.error ? "Connect to see it" : "Loading…"}
                    </Typography>
                  )}
                </Card.Body>
              </Card>
            ) : null}
          </View>
        ) : null}

        {order.status === "requested" && order.candidates ? (
          <Card>
            <Card.Body className="gap-4">
              <View className="gap-1">
                <Card.Title>
                  Request sent to {order.candidates.length}{" "}
                  {round > 1 ? "new " : ""}
                  {plural(order.candidates.length, "Maker")}
                </Card.Title>
                <Card.Description>
                  Sent {order.sentAt}
                  {round > 1
                    ? `, after ${released?.sentAfter ?? "no one accepted your first request"}`
                    : ""}
                  . {order.candidates.length === 1 ? "They" : "Each of them"}{" "}
                  can print {allModels} {plural(models, "model")}.
                  {order.candidates.length === 1
                    ? ""
                    : " The first to accept prints the whole order."}
                </Card.Description>
              </View>

              <View className="gap-2">
                <View className="flex-row items-center justify-between">
                  <Typography weight="medium">
                    Expires in {order.expiresIn}
                  </Typography>
                  <Typography color="muted">{order.expiresAt}</Typography>
                </View>
                <ProgressBar
                  value={hoursLeft}
                  maxValue={REQUEST_WINDOW_HOURS}
                  size="sm"
                  accessibilityLabel={`Time left on this request: ${hoursLeft} hours`}
                >
                  <ProgressBar.Track>
                    <ProgressBar.Fill />
                  </ProgressBar.Track>
                </ProgressBar>
              </View>

              <ListGroup
                variant="secondary"
                accessibilityLabel="Makers you asked"
              >
                {order.candidates.map((candidate, index) => {
                  const candidateOwner = candidate.owner;
                  const declined = candidate.state === "declined";
                  return (
                    <Fragment key={candidateOwner.id}>
                      {index > 0 ? <Separator className="mx-4" /> : null}
                      <ListGroup.Item>
                        <ListGroup.ItemPrefix>
                          <Avatar size="sm" alt={candidateOwner.name}>
                            <Avatar.Fallback>
                              {candidateOwner.initials}
                            </Avatar.Fallback>
                          </Avatar>
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                          <ListGroup.ItemTitle>
                            {candidateOwner.name}
                          </ListGroup.ItemTitle>
                          <ListGroup.ItemDescription>
                            {candidateOwner.area} · {candidateOwner.distance}
                          </ListGroup.ItemDescription>
                          {candidate.note ? (
                            <ListGroup.ItemDescription>
                              “{candidate.note}”
                            </ListGroup.ItemDescription>
                          ) : null}
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                          <Chip
                            size="sm"
                            variant={declined ? "tertiary" : "soft"}
                            color={declined ? "danger" : "default"}
                          >
                            <Chip.Label>
                              {declined ? "Declined" : "Waiting"}
                            </Chip.Label>
                          </Chip>
                        </ListGroup.ItemSuffix>
                      </ListGroup.Item>
                    </Fragment>
                  );
                })}
              </ListGroup>

              <Typography.Paragraph type="body-sm" color="muted">
                If no one accepts by then, you can choose up to {maxOwners}{" "}
                other Makers.
              </Typography.Paragraph>
            </Card.Body>
          </Card>
        ) : null}

        {order.status === "expired" ? (
          <Card>
            <Card.Body className="gap-4">
              <View className="gap-1">
                <Card.Title>No one accepted in 24 h</Card.Title>
                <Card.Description>
                  Your request to {askedList} ended on {order.expiredAt}. Your
                  cart of {models} {plural(models, "model")} and their options
                  are saved. Choose Makers again to send it out.
                </Card.Description>
              </View>
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <Button
                  variant="filled"
                  onPress={chooseOwnersAgain}
                  modifiers={large}
                >
                  <Text style={{ width: "100%" }} modifiers={fullWidth}>
                    Choose Makers again
                  </Text>
                </Button>
              </Host>
            </Card.Body>
          </Card>
        ) : null}

        {order.status === "released" && released ? (
          <Card>
            <Card.Body className="gap-4">
              <View className="gap-1">
                <Card.Title>{released.title}</Card.Title>
                <Card.Description>
                  {released.detail} on {order.releasedAt}. Your files and
                  options haven’t changed. Choose up to {maxOwners} new Makers
                  who can print {allModels} {plural(models, "model")}.
                </Card.Description>
              </View>
              {order.releaseReason && order.releaseCause === "makerReleased" ? (
                <Surface variant="secondary" className="gap-1">
                  <Typography type="body-sm" color="muted">
                    {order.releasedBy}’s reason
                  </Typography>
                  <Typography>“{order.releaseReason}”</Typography>
                </Surface>
              ) : null}
              <Typography.Paragraph type="body-sm" color="muted">
                {order.releasedBy} won’t be in your list for this order.
              </Typography.Paragraph>
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <Button
                  variant="filled"
                  onPress={chooseOwnersAgain}
                  modifiers={large}
                >
                  <Text style={{ width: "100%" }} modifiers={fullWidth}>
                    Choose new Makers
                  </Text>
                </Button>
              </Host>
            </Card.Body>
          </Card>
        ) : null}

        {awaiting ? null : progress}

        {awaiting && order.price ? (
          <>
            <ListGroup accessibilityLabel="Price">
              {order.lines.map((line) => (
                <Fragment key={`${line.name}-${line.material}-${line.colour}`}>
                  <ListGroup.Item
                    accessibilityLabel={`${line.name}, ${line.material}, ${line.colour}, ${line.qty} ${plural(line.qty, "piece")}`}
                  >
                    <ListGroup.ItemContent>
                      <ListGroup.ItemTitle>{line.name}</ListGroup.ItemTitle>
                      <ListGroup.ItemDescription>
                        {line.material}, {line.colour}, {line.qty}{" "}
                        {plural(line.qty, "piece")}
                      </ListGroup.ItemDescription>
                    </ListGroup.ItemContent>
                  </ListGroup.Item>
                  <Separator className="mx-4" />
                </Fragment>
              ))}
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>
                    {ownerFirstName}’s price
                  </ListGroup.ItemTitle>
                  {order.price.note ? (
                    <ListGroup.ItemDescription>
                      {`Note from ${ownerFirstName}: ${order.price.note}`}
                    </ListGroup.ItemDescription>
                  ) : null}
                </ListGroup.ItemContent>
                <ListGroup.ItemSuffix>
                  <Typography className="tabular-nums">
                    {order.price.total}
                  </Typography>
                </ListGroup.ItemSuffix>
              </ListGroup.Item>
              <Separator className="mx-4" />
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle>Service fee</ListGroup.ItemTitle>
                </ListGroup.ItemContent>
                <ListGroup.ItemSuffix>
                  <Typography color="muted" className="tabular-nums">
                    {order.serviceFee}
                  </Typography>
                </ListGroup.ItemSuffix>
              </ListGroup.Item>
              <Separator className="mx-4" />
              <ListGroup.Item>
                <ListGroup.ItemContent>
                  <ListGroup.ItemTitle className="font-semibold">
                    Total
                  </ListGroup.ItemTitle>
                </ListGroup.ItemContent>
                <ListGroup.ItemSuffix>
                  <Typography weight="bold" className="tabular-nums">
                    {order.total}
                  </Typography>
                </ListGroup.ItemSuffix>
              </ListGroup.Item>
            </ListGroup>
            <View className="flex-row gap-2 px-1">
              <SymbolView
                name={{ ios: "checkmark.shield", android: "verified_user" }}
                size={18}
                tintColor={mutedColor}
              />
              <Typography type="body-sm" color="muted" className="flex-1">
                Full refund if {ownerFirstName} can’t finish.
                {order.payBy
                  ? ` Pay by ${order.payBy} or the order comes back to you.`
                  : ""}
              </Typography>
            </View>
          </>
        ) : null}

        {inProgress && owner ? (
          <ListGroup accessibilityLabel="Your Maker">
            <ListGroup.Item
              accessibilityRole="button"
              accessibilityLabel={
                order.unread
                  ? `Message ${ownerFirstName}, ${order.unread} unread`
                  : `Message ${ownerFirstName}`
              }
              onPress={openChat}
            >
              <ListGroup.ItemPrefix>
                <SymbolView
                  name={{ ios: "bubble.left", android: "chat_bubble" }}
                  size={20}
                  tintColor={mutedColor}
                />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>
                  Message {ownerFirstName}
                </ListGroup.ItemTitle>
              </ListGroup.ItemContent>
              {order.unread ? (
                <Typography
                  type="body-sm"
                  weight="semibold"
                  className="text-link"
                >
                  {order.unread} new
                </Typography>
              ) : null}
              <ListGroup.ItemSuffix />
            </ListGroup.Item>
            {order.payment ? (
              <>
                <Separator className="mx-4" />
                <ListGroup.Item
                  accessibilityRole="button"
                  accessibilityLabel={`Receipt, paid ${order.payment.total} with ${order.payment.method}`}
                  onPress={() => openReceipt(order.id)}
                >
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={{ ios: "doc.text", android: "description" }}
                      size={20}
                      tintColor={mutedColor}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>Receipt</ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix />
                </ListGroup.Item>
              </>
            ) : null}
          </ListGroup>
        ) : null}

        {collected && owner ? (
          <Card>
            <Card.Body className="gap-4">
              <Typography.Paragraph>
                You picked up {allModels} {plural(models, "model")} ({pieces}{" "}
                {plural(pieces, "piece")}) from {ownerFirstName} on{" "}
                {order.collectedAt}.
              </Typography.Paragraph>
              <Typography.Paragraph type="body-sm" color="muted">
                {ownerFirstName}’s postal code is hidden again.{" "}
                {chatDeleted
                  ? `Your chat was deleted on ${order.chat?.deletedOn}.`
                  : `Your chat and its photos are deleted on ${order.chat?.deletesOn}.`}
              </Typography.Paragraph>
              {order.chat && !chatDeleted ? (
                <Host
                  matchContents={{ vertical: true }}
                  seedColor={accent}
                  style={{ width: "100%" }}
                >
                  <Button variant="outlined" onPress={openChat}>
                    <Text style={{ width: "100%" }} modifiers={fullWidth}>
                      Open chat
                    </Text>
                  </Button>
                </Host>
              ) : null}
            </Card.Body>
          </Card>
        ) : null}

        {owner && !collected && !awaiting && !inProgress ? (
          <ListGroup accessibilityLabel="Your Maker and where to collect">
            <ListGroup.Item>
              <ListGroup.ItemPrefix>
                <Avatar alt={owner.name}>
                  <Avatar.Fallback>{owner.initials}</Avatar.Fallback>
                </Avatar>
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>{owner.name}</ListGroup.ItemTitle>
                <ListGroup.ItemDescription>
                  {owner.area}
                </ListGroup.ItemDescription>
              </ListGroup.ItemContent>
              {hasPickup ? (
                <Host
                  matchContents
                  seedColor={accent}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={
                    order.unread
                      ? `Message ${ownerFirstName}, ${order.unread} unread`
                      : `Message ${ownerFirstName}`
                  }
                >
                  <Button
                    variant="outlined"
                    label={
                      order.unread ? `Message · ${order.unread}` : "Message"
                    }
                    onPress={openChat}
                  />
                </Host>
              ) : null}
            </ListGroup.Item>

            {hasPickup && order.pickup ? (
              <>
                <Separator className="mx-4" />
                <ListGroup.Item
                  accessibilityRole="link"
                  accessibilityLabel={
                    mapsQuery
                      ? `Open ${mapsQuery} in Maps`
                      : "Postal code not loaded yet"
                  }
                  onPress={mapsQuery ? openMaps : undefined}
                >
                  <ListGroup.ItemPrefix>
                    <SymbolView
                      name={{
                        ios: "mappin.and.ellipse",
                        android: "location_on",
                      }}
                      size={20}
                      tintColor={mutedColor}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent>
                    <ListGroup.ItemDescription>
                      Postal code
                    </ListGroup.ItemDescription>
                    <ListGroup.ItemTitle className="tabular-nums">
                      {mapsQuery ||
                        (store.error ? "Connect to see it" : "Loading…")}
                    </ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix>
                    <View className="flex-row items-center gap-1">
                      <Typography weight="medium" className="text-link">
                        Open in Maps
                      </Typography>
                      <SymbolView
                        name={{ ios: "arrow.up.right", android: "open_in_new" }}
                        size={14}
                        tintColor={linkColor}
                      />
                    </View>
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
                {ready ? (
                  <>
                    <Separator className="mx-4" />
                    <ListGroup.Item
                      accessibilityRole="button"
                      accessibilityLabel={`Change pickup time with ${ownerFirstName}`}
                      onPress={openReschedule}
                    >
                      <ListGroup.ItemPrefix>
                        <SymbolView
                          name={{ ios: "calendar", android: "calendar_month" }}
                          size={20}
                          tintColor={mutedColor}
                        />
                      </ListGroup.ItemPrefix>
                      <ListGroup.ItemContent>
                        <ListGroup.ItemTitle>
                          Change pickup time
                        </ListGroup.ItemTitle>
                      </ListGroup.ItemContent>
                      <ListGroup.ItemSuffix />
                    </ListGroup.Item>
                  </>
                ) : null}
                {ready && canReport ? (
                  <>
                    <Separator className="mx-4" />
                    <ListGroup.Item
                      accessibilityRole="button"
                      onPress={openReport}
                    >
                      <ListGroup.ItemPrefix>
                        <SymbolView
                          name={{
                            ios: "exclamationmark.bubble",
                            android: "feedback",
                          }}
                          size={20}
                          tintColor={mutedColor}
                        />
                      </ListGroup.ItemPrefix>
                      <ListGroup.ItemContent>
                        <ListGroup.ItemTitle>
                          Report a problem
                        </ListGroup.ItemTitle>
                      </ListGroup.ItemContent>
                      <ListGroup.ItemSuffix />
                    </ListGroup.Item>
                  </>
                ) : null}
                <Separator className="mx-4" />
                <View className="px-4 py-4">
                  <Typography.Paragraph type="body-sm" color="muted">
                    Agree the exact spot and time in chat. {ownerFirstName}{" "}
                    never sees your address.
                  </Typography.Paragraph>
                </View>
              </>
            ) : null}
          </ListGroup>
        ) : null}

        {awaiting ? null : (
          <View className="gap-2">
            <View className="flex-row items-baseline justify-between px-1">
              <Typography.Heading type="h5" accessibilityRole="header">
                {collected ? "What you collected" : "In this order"}
              </Typography.Heading>
              <Typography type="body-sm" color="muted">
                {models} {plural(models, "model")} · {pieces}{" "}
                {plural(pieces, "piece")}
              </Typography>
            </View>
            <ListGroup>
              {order.lines.map((line, index) => (
                <Fragment key={`${line.name}-${line.material}-${line.colour}`}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item
                    accessible
                    accessibilityLabel={`${line.name}, ${line.material}, ${line.colour}, quantity ${line.qty}${line.size ? `, ${line.size}` : ""}`}
                  >
                    <ListGroup.ItemPrefix>
                      <ModelTile image={line.image} hex={line.hex} size={56} />
                    </ListGroup.ItemPrefix>
                    <ListGroup.ItemContent>
                      <ListGroup.ItemTitle>{line.name}</ListGroup.ItemTitle>
                      <ListGroup.ItemDescription>
                        {line.material} · {line.colour} · ×{line.qty}
                      </ListGroup.ItemDescription>
                      {line.size ? (
                        <ListGroup.ItemDescription className="font-mono">
                          {line.size}
                        </ListGroup.ItemDescription>
                      ) : null}
                    </ListGroup.ItemContent>
                  </ListGroup.Item>
                </Fragment>
              ))}
            </ListGroup>
            {order.grams != null && order.minutes != null ? (
              <View className="flex-row justify-between px-1">
                <Typography type="body-sm" color="muted">
                  Filament and print time
                </Typography>
                <Typography type="body-sm" color="muted" className="font-mono">
                  {order.grams} g · {formatMinutes(order.minutes)}
                </Typography>
              </View>
            ) : order.lines.some((line) => line.url) ? (
              <Typography type="body-sm" color="muted" className="px-1">
                The Maker checks the size and print time from the link.
              </Typography>
            ) : null}
          </View>
        )}

        {order.price && !awaiting && !inProgress ? (
          <ListGroup accessibilityLabel="Price">
            <ListGroup.Item>
              <ListGroup.ItemContent>
                <ListGroup.ItemTitle>Price</ListGroup.ItemTitle>
                <ListGroup.ItemDescription>
                  {ownerFirstName
                    ? `${ownerFirstName}’s price`
                    : "Maker’s price"}
                </ListGroup.ItemDescription>
              </ListGroup.ItemContent>
              <ListGroup.ItemSuffix>
                <Typography weight="semibold" className="tabular-nums">
                  {order.price.total}
                </Typography>
              </ListGroup.ItemSuffix>
            </ListGroup.Item>
            {order.price.note ? (
              <>
                <Separator className="mx-4" />
                <View className="gap-1 px-4 py-4">
                  <Typography type="body-sm" color="muted">
                    Note from {ownerFirstName ?? "the Maker"}
                  </Typography>
                  <Typography>{order.price.note}</Typography>
                </View>
              </>
            ) : null}
            {order.payment ? (
              <>
                <Separator className="mx-4" />
                <ListGroup.Item
                  accessibilityRole="button"
                  accessibilityLabel={`Paid ${order.payment.total} with ${order.payment.method}. Open receipt`}
                  onPress={() => openReceipt(order.id)}
                >
                  <ListGroup.ItemContent>
                    <ListGroup.ItemTitle>
                      Paid {order.payment.total}
                    </ListGroup.ItemTitle>
                    <ListGroup.ItemDescription>
                      Includes the {order.serviceFee} service fee ·{" "}
                      {order.payment.when}
                    </ListGroup.ItemDescription>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix>
                    <Typography weight="medium" className="text-link">
                      Receipt
                    </Typography>
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
              </>
            ) : null}
          </ListGroup>
        ) : null}

        {order.report ? (
          <Card>
            <Card.Body className="gap-1">
              <Card.Title>You reported a problem</Card.Title>
              <Card.Description>
                Sent {order.report.at}. We reply within 1 working day.{" "}
                {ownerFirstName} isn’t paid while this is open.
              </Card.Description>
            </Card.Body>
          </Card>
        ) : null}

        {collected && owner ? (
          <View className="gap-4">
            <Typography type="body-sm" color="muted" className="px-1">
              Printed by {owner.name}, {owner.area}
              {order.rating
                ? `. You rated ${ownerFirstName} ${order.rating.stars} out of 5.`
                : ""}
            </Typography>
            {order.rating ? null : (
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ width: "100%" }}
              >
                <Button variant="outlined" onPress={openRate} modifiers={large}>
                  <Text style={{ width: "100%" }} modifiers={fullWidth}>
                    {`Rate ${ownerFirstName}`}
                  </Text>
                </Button>
              </Host>
            )}
            <Host
              matchContents={{ vertical: true }}
              seedColor={accent}
              style={{ width: "100%" }}
            >
              <Button
                variant="filled"
                onPress={addToCartAgain}
                modifiers={large}
              >
                <Text style={{ width: "100%" }} modifiers={fullWidth}>
                  Add these to cart again
                </Text>
              </Button>
            </Host>
          </View>
        ) : null}

        {canReport && !ready ? (
          <View className="items-center">
            <Host matchContents seedColor={linkColor}>
              <Button variant="text" onPress={openReport}>
                <Text textStyle={{ color: linkColor }}>Report a problem</Text>
              </Button>
            </Host>
          </View>
        ) : null}
      </ScrollView>

      {footer ? (
        <View
          className="border-t border-border bg-background px-4 pt-4"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="w-full max-w-2xl self-center">{footer}</View>
        </View>
      ) : null}
    </View>
  );
}
