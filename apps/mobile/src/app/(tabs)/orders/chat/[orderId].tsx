import { Button, Icon, Text, TextInput, useNativeState } from "@expo/ui";
import {
  accessibilityLabel,
  buttonBorderShape,
  contentShape,
  controlSize,
  frame,
  shapes,
  textFieldStyle,
} from "@expo/ui/swift-ui/modifiers";
import { BlockMenu } from "@mobile/components/block-menu";
import { useFieldStyle } from "@mobile/components/field-style";
import { Host } from "@mobile/components/host";
import { statusLabel } from "@mobile/data/mock";
import { firstName, toChatMessages } from "@mobile/data/orders";
import { useOrders } from "@mobile/data/orders-store";
import { LiveChat } from "@mobile/lib/live-chat";
import { pickPhoto } from "@mobile/lib/photo";
import { restoreDraft } from "@mobile/lib/restore-draft";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import {
  Card,
  Chip,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  View,
  type ViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The chat bar's icons: SF Symbols on iOS, Material Symbols on Android. */
const PHOTO_ICON = Icon.select({
  ios: "photo",
  android: import("@expo/material-symbols/photo.xml"),
});
const SEND_ICON = Icon.select({
  ios: "arrow.up",
  android: import("@expo/material-symbols/arrow_upward.xml"),
});

export default function OrderChatScreen() {
  const fieldStyle = useFieldStyle();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const {
    orders,
    isPending: isLoading,
    error,
    refetch,
    markRead,
    sendMessage,
  } = useOrders();
  const { toast } = useToast();
  const insets = useSafeAreaInsets();
  const accent = useThemeColor("accent");
  const muted = useThemeColor("muted");
  const fieldPlaceholder = useThemeColor("field-placeholder");
  const draft = useNativeState("");
  // The native draft state doesn't re-render, so track emptiness for Send.
  const [hasDraft, setHasDraft] = useState(false);
  /** The picked photo, shrunk to a JPEG data URL. */
  const [photo, setPhoto] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const rootRef = useRef<ViewInstance>(null);
  const [topOffset, setTopOffset] = useState(0);
  const [keyboardShown, setKeyboardShown] = useState(false);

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
  const messages = chatQuery.data ? toChatMessages(chatQuery.data) : [];

  // Remember where the unread messages started, so the divider stays visible
  // after the chat is refetched as read.
  const [divider, setDivider] = useState<
    { text?: string; beforeId: string } | null | undefined
  >();
  if (divider === undefined && chatQuery.data) {
    const index = messages.findIndex((m) => m.kind === "divider");
    setDivider(
      index >= 0 && messages[index + 1]
        ? { text: messages[index].text, beforeId: messages[index + 1].id }
        : null,
    );
  }

  // Refresh the order list once, so its unread count clears.
  const marked = useRef(false);
  useEffect(() => {
    if (!chatQuery.isSuccess || marked.current) return;
    marked.current = true;
    markRead(orderId);
  }, [chatQuery.isSuccess, markRead, orderId]);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        setKeyboardShown(true);
        scrollRef.current?.scrollToEnd({ animated: true });
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardShown(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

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

  const send = () => {
    // One at a time, so a message that fails can go back in the box
    if (isPending) return;
    const text = draft.get().trim();
    const sentPhoto = photo;
    if (!text && !sentPhoto) return;
    draft.set("");
    setHasDraft(false);
    setPhoto(undefined);
    startTransition(async () => {
      try {
        await sendMessage(order.id, text, sentPhoto);
      } catch {
        const restored = restoreDraft(text, draft.get());
        draft.set(restored);
        setHasDraft(!!restored);
        setPhoto((picked) => picked ?? sentPhoto);
        toast.show({ label: "Couldn’t send your message. Try again." });
      }
    });
  };

  const addPhoto = (source: "camera" | "library") =>
    pickPhoto(source)
      .then((picked) => picked && setPhoto(picked))
      .catch(() =>
        toast.show({ label: "Couldn’t add that photo. Try another one." }),
      );

  const choosePhoto = () =>
    Alert.alert(photo ? "Change photo" : "Add a photo", undefined, [
      { text: "Take a photo", onPress: () => addPhoto("camera") },
      { text: "Choose from library", onPress: () => addPhoto("library") },
      { text: "Cancel", style: "cancel" },
    ]);

  const canSend = !isPending && (hasDraft || !!photo);
  const tapTarget =
    Platform.OS === "ios"
      ? [frame({ minHeight: 44 }), contentShape(shapes.rectangle())]
      : [];

  return (
    <View
      ref={rootRef}
      className="flex-1 bg-background"
      onLayout={() =>
        rootRef.current?.measureInWindow((_x, y) => setTopOffset(y))
      }
    >
      {header}
      {(chatQuery.data?.state === "open" ||
        chatQuery.data?.state === "ending") && (
        <LiveChat
          orderId={orderId}
          lastId={chatQuery.data.messages.at(-1)?.id}
          onArrive={() => chatQuery.refetch()}
        />
      )}
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={topOffset}
      >
        <ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="automatic"
          className="flex-1 bg-background"
          contentContainerClassName="w-full max-w-2xl self-center p-4 gap-4"
          keyboardDismissMode="interactive"
          onContentSizeChange={() =>
            scrollRef.current?.scrollToEnd({ animated: false })
          }
        >
          <Typography.Paragraph
            type="body-sm"
            color="muted"
            align="center"
            accessibilityLabel={`Order ${order.code}, ${status}`}
          >
            <Typography type="body-sm" color="muted" className="font-mono">
              {order.code}
            </Typography>
            {` · ${status}`}
          </Typography.Paragraph>
          {chat.state === "read_only" ? (
            <Typography.Paragraph
              type="body-xs"
              color="muted"
              align="center"
              className="px-4"
            >
              This order is closed, so the chat is read-only.
            </Typography.Paragraph>
          ) : chat.state === "ending" ? (
            <Card>
              <Card.Body className="flex-row items-center gap-2">
                <Typography.Paragraph type="body-sm" className="flex-1">
                  Order complete. This chat and its photos are deleted on{" "}
                  <Typography type="body-sm" weight="medium">
                    {chat.deletesOn}
                  </Typography>
                  .
                </Typography.Paragraph>
                <Chip size="sm" variant="soft" color="warning">
                  <Chip.Label>{chat.daysLeft} days left</Chip.Label>
                </Chip>
              </Card.Body>
            </Card>
          ) : (
            <Typography.Paragraph
              type="body-xs"
              color="muted"
              align="center"
              className="px-4"
            >
              Only you and {ownerFirstName} can see this chat. It’s deleted 7
              days after pickup.
            </Typography.Paragraph>
          )}
          {messages.map((m) => {
            const dividerRow =
              divider && divider.beforeId === m.id ? (
                <View
                  className="flex-row items-center gap-2 py-1"
                  accessibilityRole="text"
                  accessibilityLabel={`${divider.text} messages`}
                >
                  <View className="flex-1">
                    <Separator />
                  </View>
                  <Typography type="body-xs" weight="medium">
                    {divider.text}
                  </Typography>
                  <View className="flex-1">
                    <Separator />
                  </View>
                </View>
              ) : null;

            if (m.kind === "divider") return null;

            if (m.kind === "system") {
              const ready = m.text?.startsWith("Ready to collect") ?? false;
              return (
                <View key={m.id} className="gap-4">
                  {dividerRow}
                  <View
                    className={`max-w-[90%] self-center rounded-full px-4 py-2 ${ready ? "bg-success-soft" : "bg-default"}`}
                  >
                    <Typography.Paragraph
                      type="body-sm"
                      color={ready ? undefined : "muted"}
                      align="center"
                      className={
                        ready ? "text-success-soft-foreground" : undefined
                      }
                    >
                      {m.text}
                    </Typography.Paragraph>
                  </View>
                </View>
              );
            }

            const mine = m.kind === "mine";
            const sender = mine ? "You" : ownerFirstName;
            const bubbleLabel = [
              m.photo ? `${sender} sent a photo` : `${sender} said`,
              m.text,
              m.time,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <View key={m.id} className="gap-4">
                {dividerRow}
                <View
                  className={`max-w-[80%] gap-1 ${mine ? "items-end self-end" : "items-start self-start"}`}
                  accessible
                  accessibilityLabel={bubbleLabel}
                >
                  {m.photo ? (
                    <View
                      className={`size-56 overflow-hidden rounded-3xl bg-surface-secondary ${mine ? "rounded-br-md" : "rounded-bl-md"}`}
                    >
                      <Image
                        source={m.photo}
                        contentFit="cover"
                        transition={150}
                        accessible={false}
                        style={{ width: "100%", height: "100%" }}
                      />
                    </View>
                  ) : null}
                  {m.text ? (
                    <View
                      className={`rounded-3xl px-4 py-2 ${mine ? "rounded-br-md bg-accent" : "rounded-bl-md border border-border bg-surface"}`}
                    >
                      <Typography.Paragraph
                        className={mine ? "text-accent-foreground" : undefined}
                      >
                        {m.text}
                      </Typography.Paragraph>
                    </View>
                  ) : null}
                  {m.time ? (
                    <Typography type="body-xs" color="muted">
                      {m.time}
                    </Typography>
                  ) : null}
                </View>
              </View>
            );
          })}
        </ScrollView>

        {chat.state === "read_only" ? null : isBlocked ? (
          <View
            className="border-t border-border bg-background px-4 pt-4"
            style={{ paddingBottom: insets.bottom + 16 }}
          >
            <Typography.Paragraph type="body-sm" color="muted" align="center">
              You blocked {ownerFirstName}. Unblock them to send a message.
            </Typography.Paragraph>
          </View>
        ) : (
          <View
            className="border-t border-border bg-background px-4 pt-2"
            style={{ paddingBottom: (keyboardShown ? 0 : insets.bottom) + 8 }}
          >
            {photo ? (
              <View className="w-full max-w-2xl self-center flex-row items-center gap-2 pb-2">
                <View className="size-12 overflow-hidden rounded-xl bg-surface-secondary">
                  <Image
                    source={photo}
                    contentFit="cover"
                    accessible={false}
                    style={{ width: "100%", height: "100%" }}
                  />
                </View>
                <Typography type="body-sm" className="flex-1">
                  Photo added
                </Typography>
                <Host
                  matchContents
                  seedColor={muted}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Remove photo"
                >
                  <Button variant="text" onPress={() => setPhoto(undefined)}>
                    <Text textStyle={{ color: muted }} modifiers={tapTarget}>
                      Remove
                    </Text>
                  </Button>
                </Host>
              </View>
            ) : null}
            <View className="w-full max-w-2xl self-center flex-row items-center gap-2">
              <Host matchContents seedColor={accent}>
                <Button
                  variant="text"
                  onPress={choosePhoto}
                  modifiers={
                    Platform.OS === "ios"
                      ? [
                          controlSize("large"),
                          accessibilityLabel(
                            photo ? "Change photo" : "Add a photo",
                          ),
                        ]
                      : []
                  }
                >
                  <Icon
                    name={PHOTO_ICON}
                    accessibilityLabel={photo ? "Change photo" : "Add a photo"}
                  />
                </Button>
              </Host>
              <Host
                matchContents={{ vertical: true }}
                seedColor={accent}
                style={{ flex: 1 }}
              >
                <TextInput
                  value={draft}
                  placeholder="Message"
                  placeholderTextColor={fieldPlaceholder}
                  accessibilityLabel={`Message ${ownerFirstName}`}
                  returnKeyType="send"
                  onChangeText={(text) => setHasDraft(text.trim().length > 0)}
                  onSubmitEditing={send}
                  style={fieldStyle}
                  modifiers={
                    Platform.OS === "ios"
                      ? [textFieldStyle("roundedBorder")]
                      : []
                  }
                />
              </Host>
              <Host matchContents seedColor={accent}>
                <Button
                  variant="filled"
                  disabled={!canSend}
                  onPress={send}
                  modifiers={
                    Platform.OS === "ios"
                      ? [
                          controlSize("large"),
                          buttonBorderShape("circle"),
                          accessibilityLabel("Send message"),
                        ]
                      : []
                  }
                >
                  <Icon name={SEND_ICON} accessibilityLabel="Send message" />
                </Button>
              </Host>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
