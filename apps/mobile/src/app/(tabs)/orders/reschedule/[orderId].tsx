import { Button, Text } from "@expo/ui";
import { controlSize, frame } from "@expo/ui/swift-ui/modifiers";
import { Host } from "@mobile/components/host";
import { firstName } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import { useToast } from "@mobile/lib/use-toast";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { ListGroup, Separator, Typography, useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { Fragment, useState, useTransition } from "react";
import { ActivityIndicator, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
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
const TIMES = ["Morning", "Afternoon", "Evening"] as const;
const HOURS: Record<(typeof TIMES)[number], string> = {
  Morning: "9 am to 12 pm",
  Afternoon: "12 to 5 pm",
  Evening: "5 to 9 pm",
};

/** The next 5 days from tomorrow, e.g. { weekday: "Mon", date: 21, full: "Mon 21 Dec" }. */
const nextDays = () =>
  [1, 2, 3, 4, 5].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const weekday = WEEKDAYS[d.getDay()];
    return {
      weekday,
      date: d.getDate(),
      full: `${weekday} ${d.getDate()} ${MONTHS[d.getMonth()]}`,
    };
  });

export default function RescheduleScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const {
    orders,
    isPending: ordersPending,
    error,
    refetch,
    sendMessage,
  } = useOrders();
  const { toast } = useToast();
  const insets = useSafeAreaInsets();
  const [accent, muted, link] = useThemeColor(["accent", "muted", "link"]);
  const [days] = useState(nextDays);
  const [day, setDay] = useState(days[0].full);
  const [time, setTime] = useState<(typeof TIMES)[number]>("Evening");
  const [isPending, startTransition] = useTransition();

  const order = orders.find((o) => o.id === orderId);
  const owner = order?.owner;

  if (!order && ordersPending) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel="Loading order" />
      </View>
    );
  }

  if (!order && error) {
    const loggedOut = error.code === "UNAUTHORIZED";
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
                name={
                  loggedOut
                    ? { ios: "person.crop.circle", android: "account_circle" }
                    : { ios: "wifi.exclamationmark", android: "wifi_off" }
                }
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {loggedOut
                ? "Log in to see this order"
                : "Couldn’t load this order"}
            </EmptyState.Title>
            <EmptyState.Description>
              {loggedOut
                ? "Your orders and chats with Makers are kept with your account."
                : "Check your connection and try again."}
            </EmptyState.Description>
          </EmptyState.Header>
          <EmptyState.Content>
            <Host matchContents seedColor={accent}>
              <Button
                variant="filled"
                label={loggedOut ? "Log in" : "Try again"}
                onPress={loggedOut ? () => router.push("/login") : refetch}
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  if (!order || !owner) {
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
                name={{ ios: "calendar", android: "calendar_month" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              No pickup for this order
            </EmptyState.Title>
            <EmptyState.Description>
              You can ask for another time once a Maker has your order.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  const ownerFirstName = firstName(owner.name);
  const current = order.pickup?.window;

  const ask = () => {
    const text = `Can I collect on ${day}, ${time.toLowerCase()} instead?`;
    startTransition(async () => {
      try {
        await sendMessage(order.id, text);
        router.replace({
          pathname: "/orders/chat/[orderId]",
          params: { orderId: order.id },
        });
      } catch {
        toast.show({ label: "Couldn’t send your message. Try again." });
      }
    });
  };

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="flex-1"
        contentContainerClassName="w-full max-w-2xl self-center p-4 gap-6"
      >
        <View className="gap-1">
          <Typography.Heading type="h3" accessibilityRole="header">
            Pick another time
          </Typography.Heading>
          {current ? (
            <Typography.Paragraph type="body-sm" color="muted">
              Your pickup time now: {current}
            </Typography.Paragraph>
          ) : null}
        </View>

        <View className="gap-2">
          <Typography type="body-sm" color="muted" className="px-4">
            Day
          </Typography>
          <ListGroup accessibilityLabel="Day" accessibilityRole="radiogroup">
            {days.map((d, index) => {
              const selected = d.full === day;
              return (
                <Fragment key={d.full}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item
                    accessibilityRole="radio"
                    accessibilityLabel={d.full}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setDay(d.full)}
                  >
                    <ListGroup.ItemContent>
                      <ListGroup.ItemTitle>{d.full}</ListGroup.ItemTitle>
                    </ListGroup.ItemContent>
                    {selected ? (
                      <ListGroup.ItemSuffix>
                        <SymbolView
                          name={{ ios: "checkmark", android: "check" }}
                          size={18}
                          tintColor={link}
                        />
                      </ListGroup.ItemSuffix>
                    ) : null}
                  </ListGroup.Item>
                </Fragment>
              );
            })}
          </ListGroup>
        </View>

        <View className="gap-2">
          <Typography type="body-sm" color="muted" className="px-4">
            Time
          </Typography>
          <ListGroup accessibilityLabel="Time" accessibilityRole="radiogroup">
            {TIMES.map((t, index) => {
              const selected = t === time;
              return (
                <Fragment key={t}>
                  {index > 0 ? <Separator className="mx-4" /> : null}
                  <ListGroup.Item
                    accessibilityRole="radio"
                    accessibilityLabel={`${t}, ${HOURS[t]}`}
                    accessibilityState={{ checked: selected }}
                    onPress={() => setTime(t)}
                  >
                    <ListGroup.ItemContent>
                      <ListGroup.ItemTitle>{t}</ListGroup.ItemTitle>
                      <ListGroup.ItemDescription>
                        {HOURS[t]}
                      </ListGroup.ItemDescription>
                    </ListGroup.ItemContent>
                    {selected ? (
                      <ListGroup.ItemSuffix>
                        <SymbolView
                          name={{ ios: "checkmark", android: "check" }}
                          size={18}
                          tintColor={link}
                        />
                      </ListGroup.ItemSuffix>
                    ) : null}
                  </ListGroup.Item>
                </Fragment>
              );
            })}
          </ListGroup>
        </View>
      </ScrollView>

      <View
        className="gap-4 border-t border-border bg-background px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}
      >
        <Typography type="body-sm" color="muted" align="center">
          Nothing changes until {ownerFirstName} says yes in chat.
        </Typography>
        <Host
          matchContents={{ vertical: true }}
          seedColor={accent}
          style={{ width: "100%" }}
        >
          <Button
            variant="filled"
            disabled={isPending}
            onPress={ask}
            modifiers={Platform.OS === "ios" ? [controlSize("large")] : []}
          >
            <Text
              style={{ width: "100%" }}
              modifiers={
                Platform.OS === "ios" ? [frame({ maxWidth: Infinity })] : []
              }
            >
              {`Ask ${ownerFirstName}`}
            </Text>
          </Button>
        </Host>
      </View>
    </View>
  );
}
