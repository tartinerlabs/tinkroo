import { Button } from "@expo/ui";
import { BlockMenu } from "@mobile/components/block-menu";
import { Host } from "@mobile/components/host";
import { OrderChat, useChatScreen } from "@mobile/components/order-chat";
import { statusLabel } from "@mobile/data/mock";
import { firstName } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import { useTRPC } from "@mobile/lib/trpc";
import { useQuery } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { useEffect, useRef } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

export default function OrderChatScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const {
    orders,
    isPending: isLoading,
    error,
    refetch,
    markRead,
    sendMessage,
  } = useOrders();
  const accent = useThemeColor("accent");
  const muted = useThemeColor("muted");

  const order = orders.find((o) => o.id === orderId);
  const chat = order?.chat;
  const owner = order?.owner;

  // Opening the chat marks the maker's messages as read on the server.
  const trpc = useTRPC();
  const chatQuery = useQuery({
    ...trpc.orders.chat.queryOptions({ id: orderId }),
    enabled: !!chat && chat.state !== "deleted",
  });
  const isBlocked = !!useQuery({
    ...trpc.settings.privacy.orderBlock.queryOptions({ orderId }),
    enabled: !!chat,
  }).data?.isBlocked;

  // Refresh the order list once, so its unread count clears.
  const marked = useRef(false);
  useEffect(() => {
    if (!chatQuery.isSuccess || marked.current) return;
    marked.current = true;
    markRead(orderId);
  }, [chatQuery.isSuccess, markRead, orderId]);

  const screen = useChatScreen(chatQuery.data);

  if (!order && isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Stack.Screen options={{ title: "Chat" }} />
        <ActivityIndicator accessibilityLabel="Loading chat" />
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
        <Stack.Screen options={{ title: "Chat" }} />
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
                : "Couldn’t load this chat"}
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

  if (!order || !owner || !chat) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
      >
        <Stack.Screen options={{ title: "Chat" }} />
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "bubble.left.and.bubble.right", android: "forum" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              No chat for this order
            </EmptyState.Title>
            <EmptyState.Description>
              The chat opens when a Maker accepts your request.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  const ownerFirstName = firstName(owner.name);
  const status = statusLabel(order.status);

  const header = (
    <>
      <Stack.Screen options={{ title: owner.name }} />
      <BlockMenu orderId={orderId} name={ownerFirstName} />
    </>
  );

  if (chat.state === "deleted") {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
      >
        {header}
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={{ ios: "trash", android: "delete" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              This chat was deleted on {chat.deletedOn}.
            </EmptyState.Title>
            <EmptyState.Description>
              Order details stay in Orders.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  if (chatQuery.isError && !chatQuery.data) {
    const loggedOut = chatQuery.error.data?.code === "UNAUTHORIZED";
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        className="bg-background"
        contentContainerClassName="w-full max-w-2xl self-center flex-grow justify-center p-4"
      >
        {header}
        <EmptyState>
          <EmptyState.Header>
            <EmptyState.Media variant="icon">
              <SymbolView
                name={
                  loggedOut
                    ? { ios: "person.crop.circle", android: "account_circle" }
                    : { ios: "exclamationmark.bubble", android: "feedback" }
                }
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              {loggedOut
                ? "Log in to see this order"
                : "Couldn’t load this chat"}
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
                onPress={() =>
                  loggedOut ? router.push("/login") : chatQuery.refetch()
                }
              />
            </Host>
          </EmptyState.Content>
        </EmptyState>
      </ScrollView>
    );
  }

  return (
    <OrderChat
      orderId={orderId}
      header={header}
      name={ownerFirstName}
      code={order.code}
      codeLabel={`Order ${order.code}`}
      status={status}
      chat={chatQuery.data}
      state={chat.state}
      deletesOn={chat.deletesOn}
      daysLeft={chat.daysLeft}
      isBlocked={isBlocked}
      screen={screen}
      onArrive={() => chatQuery.refetch()}
      onSend={(text, photo) => sendMessage(order.id, text, photo)}
    />
  );
}
