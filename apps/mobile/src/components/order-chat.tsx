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
import { useFieldStyle } from "@mobile/components/field-style";
import { Host } from "@mobile/components/host";
import { toChatMessages } from "@mobile/data/orders";
import type { OrderChat as AppOrderChat } from "@mobile/data/types";
import { LiveChat } from "@mobile/lib/live-chat";
import { pickPhoto } from "@mobile/lib/photo";
import { restoreDraft } from "@mobile/lib/restore-draft";
import { useToast } from "@mobile/lib/use-toast";
import type { OrderChat as ApiOrderChat } from "@web/lib/data/types";
import { Image } from "expo-image";
import {
  Card,
  Chip,
  Separator,
  Typography,
  useThemeColor,
} from "heroui-native";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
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

/** What both the customer's and the Maker's chat query answer with. */
type LoadedChat = Pick<ApiOrderChat, "state" | "messages" | "firstUnreadId">;

/**
 * What a chat screen remembers while it's open. The route calls this, not
 * OrderChat, so the message being written and the divider are still there
 * after the screen showed something else, such as "Log in".
 */
export function useChatScreen(chat: LoadedChat | null | undefined) {
  const draft = useNativeState("");
  // The native draft state doesn't re-render, so track emptiness for Send.
  const [hasDraft, setHasDraft] = useState(false);
  /** The picked photo, shrunk to a JPEG data URL. */
  const [photo, setPhoto] = useState<string>();
  const [isPending, startTransition] = useTransition();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [topOffset, setTopOffset] = useState(0);
  const [keyboardShown, setKeyboardShown] = useState(false);
  const messages = chat ? toChatMessages(chat) : [];

  // Remember where the unread messages started, so the divider stays visible
  // after the chat is refetched as read.
  const [divider, setDivider] = useState<
    { text?: string; beforeId: string } | null | undefined
  >();
  if (divider === undefined && chat) {
    const index = messages.findIndex((m) => m.kind === "divider");
    setDivider(
      index >= 0 && messages[index + 1]
        ? { text: messages[index].text, beforeId: messages[index + 1].id }
        : null,
    );
  }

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

  return {
    draft,
    hasDraft,
    setHasDraft,
    photo,
    setPhoto,
    isPending,
    startTransition,
    scrollRef,
    topOffset,
    setTopOffset,
    keyboardShown,
    messages,
    divider,
  };
}

/** Above the messages: who can see the chat, and when it closes or is deleted. */
function ChatNote({
  state,
  name,
  deletesOn,
  daysLeft,
}: {
  state: AppOrderChat["state"];
  name: string;
  deletesOn?: string;
  daysLeft?: number;
}) {
  if (state === "read_only") {
    return (
      <Typography.Paragraph
        type="body-xs"
        color="muted"
        align="center"
        className="px-4"
      >
        This order is closed, so the chat is read-only.
      </Typography.Paragraph>
    );
  }
  if (state === "ending") {
    return (
      <Card>
        <Card.Body className="flex-row items-center gap-2">
          <Typography.Paragraph type="body-sm" className="flex-1">
            Order complete. This chat and its photos are deleted on{" "}
            <Typography type="body-sm" weight="medium">
              {deletesOn}
            </Typography>
            .
          </Typography.Paragraph>
          <Chip size="sm" variant="soft" color="warning">
            <Chip.Label>{daysLeft} days left</Chip.Label>
          </Chip>
        </Card.Body>
      </Card>
    );
  }
  return (
    <Typography.Paragraph
      type="body-xs"
      color="muted"
      align="center"
      className="px-4"
    >
      Only you and {name} can see this chat. It’s deleted 7 days after pickup.
    </Typography.Paragraph>
  );
}

/** An order's chat, for its customer and its Maker: the messages, and the bar to send one. */
export function OrderChat({
  orderId,
  header,
  name,
  code,
  codeLabel,
  status,
  chat,
  state,
  deletesOn,
  daysLeft,
  isBlocked,
  screen,
  onArrive,
  onSend,
}: {
  orderId: string;
  /** The screen's title and menu. */
  header: ReactNode;
  /** The other person's first name. */
  name: string;
  /** "TK-1041", shown above the messages. */
  code: string;
  /** The code as a screen reader says it, e.g. "Order TK-1041". */
  codeLabel: string;
  status: string;
  /** Unset until it loads. */
  chat: LoadedChat | null | undefined;
  /** Decides what shows. The customer's comes from their order, not the loaded chat. */
  state: AppOrderChat["state"];
  /** The day the chat is deleted, e.g. "Tue 9 Dec". */
  deletesOn?: string;
  daysLeft?: number;
  /** Whether this person blocked the other. */
  isBlocked: boolean;
  screen: ReturnType<typeof useChatScreen>;
  /** Called when a newer message arrives: refetch the chat. */
  onArrive: () => void;
  /** Rejects if the message didn't send, so it goes back in the box. */
  onSend: (text: string, photo?: string) => Promise<void>;
}) {
  const fieldStyle = useFieldStyle();
  const { toast } = useToast();
  const insets = useSafeAreaInsets();
  const accent = useThemeColor("accent");
  const muted = useThemeColor("muted");
  const fieldPlaceholder = useThemeColor("field-placeholder");
  const rootRef = useRef<ViewInstance>(null);
  const {
    draft,
    hasDraft,
    setHasDraft,
    photo,
    setPhoto,
    isPending,
    startTransition,
    scrollRef,
    topOffset,
    setTopOffset,
    keyboardShown,
    messages,
    divider,
  } = screen;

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
        await onSend(text, sentPhoto);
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
      {(chat?.state === "open" || chat?.state === "ending") && (
        <LiveChat
          orderId={orderId}
          lastId={chat.messages.at(-1)?.id}
          onArrive={onArrive}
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
            accessibilityLabel={`${codeLabel}, ${status}`}
          >
            <Typography type="body-sm" color="muted" className="font-mono">
              {code}
            </Typography>
            {` · ${status}`}
          </Typography.Paragraph>
          <ChatNote
            state={state}
            name={name}
            deletesOn={deletesOn}
            daysLeft={daysLeft}
          />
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
            const sender = mine ? "You" : name;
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

        {state !== "read_only" &&
          (isBlocked ? (
            <View
              className="border-t border-border bg-background px-4 pt-4"
              style={{ paddingBottom: insets.bottom + 16 }}
            >
              <Typography.Paragraph type="body-sm" color="muted" align="center">
                You blocked {name}. Unblock them to send a message.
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
                      accessibilityLabel={
                        photo ? "Change photo" : "Add a photo"
                      }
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
                    accessibilityLabel={`Message ${name}`}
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
          ))}
      </KeyboardAvoidingView>
    </View>
  );
}
