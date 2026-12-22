import { Button, Text } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { AccountToolbar } from "@mobile/components/account-button";
import { Host } from "@mobile/components/host";
import { ModelTile } from "@mobile/components/model-tile";
import { StatusChip } from "@mobile/components/status-chip";
import { statusLabel } from "@mobile/data/mock";
import { useOrders } from "@mobile/data/store";
import type { Order } from "@mobile/data/types";
import { useToast } from "@mobile/lib/use-toast";
import { useFocusEffect, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  ListGroup,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { Badge, EmptyState } from "heroui-native-pro";
import { Fragment, useTransition } from "react";
import { Platform, RefreshControl, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

/**
 * Orders waiting on the customer, most urgent first, as on Home: pay, collect,
 * or choose Makers again.
 */
const ordersNeedingYou = (orders: Order[]) => [
  ...orders.filter((o) => o.awaitingPayment),
  ...orders.filter((o) => !o.awaitingPayment && o.status === "ready"),
  ...orders.filter((o) => o.status === "expired" || o.status === "released"),
];
const inProgressStatuses: Order["status"][] = [
  "requested",
  "accepted",
  "printing",
];

function unreadLabel(count: number) {
  return `${count} unread ${count === 1 ? "message" : "messages"}`;
}

// Show the model the title names, not just the first line.
const leadLine = (order: Order) =>
  order.lines.find((line) => order.title.startsWith(line.name)) ??
  order.lines[0];

const rowLabel = (order: Order) =>
  [
    order.title,
    order.awaitingPayment ? "Payment due" : statusLabel[order.status],
    order.summary,
    order.unread ? unreadLabel(order.unread) : null,
  ]
    .filter(Boolean)
    .join(", ");

function UnreadBadge({ count }: { count: number }) {
  const mutedColor = useThemeColor("muted");
  return (
    <View
      accessible
      accessibilityLabel={unreadLabel(count)}
      className="flex-row items-center gap-1"
    >
      <SymbolView
        name={{ ios: "bubble.left", android: "chat_bubble" }}
        size={14}
        tintColor={mutedColor}
      />
      <Badge size="sm" color="danger">
        <Badge.Label>{count}</Badge.Label>
      </Badge>
    </View>
  );
}

/** Grouped list of compact rows with a photo, title, status and summary. */
function OrderList({ orders, label }: { orders: Order[]; label: string }) {
  const router = useRouter();
  const link = useThemeColor("link");

  return (
    <ListGroup accessibilityLabel={label}>
      {orders.map((order, index) => {
        const lead = leadLine(order);
        return (
          <Fragment key={order.id}>
            {index > 0 ? <Separator className="mx-4" /> : null}
            <ListGroup.Item
              accessibilityRole="button"
              accessibilityLabel={rowLabel(order)}
              // The Rate button sits inside this row, which screen readers
              // read as one element, so it is offered as a row action too.
              accessibilityActions={
                order.status === "collected" && !order.rating && !order.unread
                  ? [
                      {
                        name: "rate",
                        label: `Rate ${order.owner?.name ?? "your Maker"}`,
                      },
                    ]
                  : undefined
              }
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "rate") {
                  router.push({
                    pathname: "/rate/[orderId]",
                    params: { orderId: order.id },
                  });
                }
              }}
              onPress={() =>
                router.push({
                  pathname: "/orders/[orderId]",
                  params: { orderId: order.id },
                })
              }
            >
              <ListGroup.ItemPrefix>
                <ModelTile image={lead.image} hex={lead.hex} size={60} />
              </ListGroup.ItemPrefix>
              <ListGroup.ItemContent className="gap-1">
                <ListGroup.ItemTitle>{order.title}</ListGroup.ItemTitle>
                {order.status === "collected" ? null : (
                  <View className="items-start">
                    <StatusChip
                      status={order.status}
                      awaitingPayment={order.awaitingPayment}
                    />
                  </View>
                )}
                <ListGroup.ItemDescription>
                  {order.summary}
                </ListGroup.ItemDescription>
                <ListGroup.ItemDescription className="font-mono text-xs">
                  {order.code}
                </ListGroup.ItemDescription>
              </ListGroup.ItemContent>
              {order.unread ? (
                <UnreadBadge count={order.unread} />
              ) : order.status === "collected" && !order.rating ? (
                <Host
                  matchContents
                  seedColor={link}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`Rate ${order.owner?.name ?? "your Maker"}`}
                >
                  <Button
                    variant="text"
                    onPress={() =>
                      router.push({
                        pathname: "/rate/[orderId]",
                        params: { orderId: order.id },
                      })
                    }
                  >
                    <Text textStyle={{ color: link, fontWeight: "600" }}>
                      Rate
                    </Text>
                  </Button>
                </Host>
              ) : (
                <ListGroup.ItemSuffix />
              )}
            </ListGroup.Item>
          </Fragment>
        );
      })}
    </ListGroup>
  );
}

export default function OrdersScreen() {
  const store = useOrders();
  const { orders, error, refetch, refetchOnFocus } = store;
  const { toast } = useToast();
  const mutedColor = useThemeColor("muted");
  const accentColor = useThemeColor("accent");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  useFocusEffect(refetchOnFocus);
  const refreshControl = (
    <RefreshControl
      refreshing={isPending}
      onRefresh={() =>
        startTransition(async () => {
          const { isError } = await refetch();
          if (isError)
            toast.show({
              label: "Couldn't refresh. Try again.",
            });
        })
      }
      tintColor={accentColor}
      colors={[accentColor]}
    />
  );

  if (store.isPending) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <AccountToolbar showLogIn={false} />
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading orders"
          className="gap-2"
        >
          <SkeletonGroup.Item className="mx-4 h-4 w-24 rounded-md" />
          <ListGroup>
            {[0, 1, 2].map((index) => (
              <Fragment key={index}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemPrefix>
                    <SkeletonGroup.Item className="size-15 rounded-xl" />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent className="gap-2">
                    <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                    <SkeletonGroup.Item className="h-6 w-24 rounded-full" />
                    <SkeletonGroup.Item className="h-3 w-1/2 rounded-md" />
                  </ListGroup.ItemContent>
                </ListGroup.Item>
              </Fragment>
            ))}
          </ListGroup>
        </SkeletonGroup>
      </ScrollView>
    );
  }

  const loggedOut = error?.code === "UNAUTHORIZED";
  // A failed refresh keeps the orders already on screen.
  if (error && (loggedOut || orders.length === 0)) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        {/* The page itself asks to log in, so the header doesn't. */}
        <AccountToolbar showLogIn={!loggedOut} />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={
                  loggedOut
                    ? { ios: "person.crop.circle", android: "account_circle" }
                    : { ios: "wifi.exclamationmark", android: "wifi_off" }
                }
                size={26}
                tintColor={mutedColor}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {loggedOut ? "Log in to see your orders" : "Couldn't load orders"}
            </EmptyState.Title>
            <EmptyState.Description>
              {loggedOut
                ? "Your orders and chats with Makers are kept with your account."
                : "Check your connection and try again."}
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accentColor}>
              <Button
                variant="filled"
                label={loggedOut ? "Log in" : "Try again"}
                modifiers={largeButton}
                onPress={loggedOut ? () => router.push("/login") : refetch}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  if (orders.length === 0) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={refreshControl}
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        <AccountToolbar />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "shippingbox", android: "package_2" }}
                size={26}
                tintColor={mutedColor}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              No orders yet
            </EmptyState.Title>
            <EmptyState.Description>
              Share a 3D model from Printables, and a Maker near you prints it.
              Your orders show up here.
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accentColor}>
              <Button
                variant="filled"
                label="Start an order"
                modifiers={largeButton}
                onPress={() => router.push("/home")}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  const needsYou = ordersNeedingYou(orders);
  const inProgress = orders.filter(
    (o) => !o.awaitingPayment && inProgressStatuses.includes(o.status),
  );
  const done = orders.filter((o) => o.status === "collected");

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={refreshControl}
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
    >
      <AccountToolbar />
      {[
        { title: "Needs you", orders: needsYou },
        { title: "In progress", orders: inProgress },
        { title: "Collected", orders: done },
      ].map((section) =>
        section.orders.length > 0 ? (
          <View key={section.title} className="gap-2">
            <Typography
              type="body-sm"
              weight="semibold"
              color="muted"
              accessibilityRole="header"
              className="px-4"
            >
              {section.title}
            </Typography>
            <OrderList
              orders={section.orders}
              label={`${section.title} orders`}
            />
          </View>
        ) : null,
      )}
    </ScrollView>
  );
}
