import { Button } from "@expo/ui";
import { controlSize } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { setMode } from "@mobile/lib/mode";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  ListGroup,
  Separator,
  SkeletonGroup,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useEffect } from "react";
import { Platform, ScrollView, View } from "react-native";

const largeButton = Platform.OS === "ios" ? [controlSize("large")] : [];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Singapore time (UTC+8, no daylight saving), read with the UTC getters. */
const sg = (ms: number) => new Date(ms + 8 * 3_600_000);
const sgDay = (ms: number) => sg(ms).toISOString().slice(0, 10);

/** "40 min" or "2 h" today, "Thu" this week, else "9 Dec". */
function when(iso: string, now: number) {
  const at = Date.parse(iso);
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (sgDay(at) === sgDay(now)) {
    if (minutes < 1) return "Now";
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)} h`;
  }
  const d = sg(at);
  if (now - at < 6 * 24 * 3_600_000) return DAYS[d.getUTCDay()];
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The customer's in-app notifications, from their orders. */
export default function NotificationsScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  const list = useQuery(trpc.notifications.list.queryOptions());
  const { mutate: markRead } = useMutation(
    trpc.notifications.markRead.mutationOptions(),
  );

  // Opening the list reads everything. The dots stay while it is open, and
  // the bell in the header updates once the customer leaves.
  useEffect(() => {
    markRead();
    return () => {
      queryClient.invalidateQueries({
        queryKey: trpc.notifications.list.queryKey(),
      });
    };
  }, [markRead, queryClient, trpc]);

  if (list.isPending) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <SkeletonGroup
          accessible
          accessibilityLabel="Loading notifications"
          className="gap-2"
        >
          <SkeletonGroup.Item className="mx-1 h-4 w-16 rounded-md" />
          <ListGroup>
            {[0, 1, 2].map((index) => (
              <Fragment key={index}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item>
                  <ListGroup.ItemContent className="gap-2">
                    <SkeletonGroup.Item className="h-3 w-16 rounded-md" />
                    <SkeletonGroup.Item className="h-4 w-3/4 rounded-md" />
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix className="self-start">
                    <SkeletonGroup.Item className="h-3 w-8 rounded-md" />
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
              </Fragment>
            ))}
          </ListGroup>
        </SkeletonGroup>
      </ScrollView>
    );
  }

  const items = list.data ?? [];
  const loggedOut = list.error?.data?.code === "UNAUTHORIZED";

  if (list.isError || items.length === 0) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center p-4 pt-8"
      >
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={
                  loggedOut
                    ? { ios: "person.crop.circle", android: "account_circle" }
                    : list.isError
                      ? { ios: "wifi.exclamationmark", android: "wifi_off" }
                      : { ios: "bell", android: "notifications" }
                }
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {loggedOut
                ? "Log in to see your notifications"
                : list.isError
                  ? "Couldn't load notifications"
                  : "No notifications yet"}
            </EmptyState.Title>
            <EmptyState.Description>
              {loggedOut
                ? "Updates about your orders are kept with your account."
                : list.isError
                  ? "Check your connection and try again."
                  : "When a Maker accepts, sends a photo or has your prints ready, it shows up here."}
            </EmptyState.Description>
          </EmptyState.Header>
          {list.isError ? (
            <EmptyState.Content>
              <Host matchContents seedColor={accent}>
                <Button
                  variant="filled"
                  label={loggedOut ? "Log in" : "Try again"}
                  modifiers={largeButton}
                  onPress={() =>
                    loggedOut ? router.push("/login") : list.refetch()
                  }
                />
              </Host>
            </EmptyState.Content>
          ) : null}
        </EmptyState>
      </ScrollView>
    );
  }

  // eslint-disable-next-line react-hooks/purity -- "40 min ago" is meant to be read at each render
  const now = Date.now();
  const today = items.filter((n) => sgDay(Date.parse(n.at)) === sgDay(now));
  const earlier = items.filter((n) => sgDay(Date.parse(n.at)) !== sgDay(now));

  // Order updates belong to shopping, so open them there.
  const open = (item: (typeof items)[number]) => {
    setMode("shopping");
    return item.kind === "photo"
      ? router.push(
          {
            pathname: "/orders/chat/[orderId]",
            params: { orderId: item.orderId },
          },
          { withAnchor: true },
        )
      : router.push(
          {
            pathname: "/orders/[orderId]",
            params: { orderId: item.orderId },
          },
          // Under the Orders list, so back goes there.
          { withAnchor: true },
        );
  };

  const section = (title: string, group: typeof items) =>
    group.length > 0 ? (
      <View className="gap-2">
        <Typography
          type="body-sm"
          weight="semibold"
          color="muted"
          accessibilityRole="header"
          className="mx-1"
        >
          {title}
        </Typography>
        <ListGroup accessibilityLabel={`${title} notifications`}>
          {group.map((item, index) => {
            const time = when(item.at, now);
            return (
              <Fragment key={item.id}>
                {index > 0 ? <Separator className="mx-4" /> : null}
                <ListGroup.Item
                  accessibilityRole="button"
                  accessibilityLabel={[
                    item.read ? null : "New",
                    item.code,
                    item.text,
                    time,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  onPress={() => open(item)}
                >
                  <ListGroup.ItemPrefix className="self-start pt-2">
                    <View
                      className={`size-2 rounded-full ${item.read ? "bg-transparent" : "bg-link"}`}
                    />
                  </ListGroup.ItemPrefix>
                  <ListGroup.ItemContent className="gap-1">
                    <ListGroup.ItemDescription className="font-mono text-xs">
                      {item.code}
                    </ListGroup.ItemDescription>
                    <ListGroup.ItemTitle
                      className={item.read ? "font-normal" : "font-semibold"}
                    >
                      {item.text}
                    </ListGroup.ItemTitle>
                  </ListGroup.ItemContent>
                  <ListGroup.ItemSuffix className="self-start pt-1">
                    <Typography type="body-xs" color="muted">
                      {time}
                    </Typography>
                  </ListGroup.ItemSuffix>
                </ListGroup.Item>
              </Fragment>
            );
          })}
        </ListGroup>
      </View>
    ) : null;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      className="bg-background"
      contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
    >
      {section("Today", today)}
      {section("Earlier", earlier)}
    </ScrollView>
  );
}
