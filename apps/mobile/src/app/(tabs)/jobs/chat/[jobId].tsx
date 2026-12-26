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
import { SetupFallback } from "@mobile/components/maker-setup";
import { dayLabel, jobStatusName } from "@mobile/data/jobs";
import { toChatMessages } from "@mobile/data/orders";
import { LiveChat } from "@mobile/lib/live-chat";
import { pickPhoto } from "@mobile/lib/photo";
import { restoreDraft } from "@mobile/lib/restore-draft";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Stack, useLocalSearchParams } from "expo-router";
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

/** Whole days left until a time, never below 0. */
const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));

/** The Maker's chat with a job's customer, as the customer's order chat. */
export default function JobChatScreen() {
  const fieldStyle = useFieldStyle();
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const queryClient = useQueryClient();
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

  // Opening the chat marks the customer's messages as read on the server.
  const trpc = useTRPC();
  const jobQuery = useQuery(trpc.maker.job.queryOptions({ id: jobId }));
  const job = jobQuery.data?.job;
  const chatQuery = useQuery({
    ...trpc.maker.jobChat.queryOptions({ id: jobId }),
    enabled: !!job && job.chatState !== "deleted",
  });
  const chat = chatQuery.data;
  const isBlocked = !!useQuery({
    ...trpc.settings.privacy.orderBlock.queryOptions({ orderId: jobId }),
    enabled: !!job,
  }).data?.isBlocked;
  const postMessage = useMutation(trpc.maker.sendJobMessage.mutationOptions());

  /** The job and the list, so their unread counts clear. */
  const refreshJob = () =>
    Promise.all(
      [
        trpc.maker.job.queryKey({ id: jobId }),
        trpc.maker.jobs.queryKey(),
        trpc.maker.jobChat.queryKey({ id: jobId }),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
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

  // Refresh the job once, so its unread count clears.
  const marked = useRef(false);
  useEffect(() => {
    if (!chatQuery.isSuccess || marked.current) return;
    marked.current = true;
    queryClient.invalidateQueries({ queryKey: trpc.maker.jobs.queryKey() });
    queryClient.invalidateQueries({
      queryKey: trpc.maker.job.queryKey({ id: jobId }),
    });
  }, [chatQuery.isSuccess, queryClient, trpc, jobId]);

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

  if (
    jobQuery.isPending ||
    (job && job.chatState !== "deleted" && chatQuery.isPending)
  ) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator accessibilityLabel="Loading chat" />
      </View>
    );
  }

  if (!job && !jobQuery.isSuccess) {
    return (
      <>
        <Stack.Screen options={{ title: "Chat" }} />
        <SetupFallback setup={jobQuery} title="Couldn’t load this chat" />
      </>
    );
  }

  if (!job) {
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
              No chat for this job
            </EmptyState.Title>
            <EmptyState.Description>
              It may have been another Maker's.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  const { customer } = job;
  const ownerFirstName = customer.firstName;
  const status = jobStatusName(job.status);
  const deletesOn = job.chatDeletesOn ? dayLabel(job.chatDeletesOn) : undefined;
  const daysLeft = job.chatDeletesOn ? daysUntil(job.chatDeletesOn) : undefined;

  const header = (
    <>
      <Stack.Screen options={{ title: customer.name }} />
      <BlockMenu orderId={jobId} name={ownerFirstName} />
    </>
  );

  if (job.chatState === "deleted") {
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
              {deletesOn
                ? `This chat was deleted on ${deletesOn}.`
                : "This chat was deleted."}
            </EmptyState.Title>
            <EmptyState.Description>
              Job details stay in Jobs.
            </EmptyState.Description>
          </EmptyState.Header>
        </EmptyState>
      </ScrollView>
    );
  }

  if (!chat) {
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
                name={{ ios: "exclamationmark.bubble", android: "feedback" }}
                size={26}
                tintColor={muted}
              />
            </EmptyState.Media>
            <EmptyState.Title className="font-semibold">
              Couldn’t load this chat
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
                onPress={() => chatQuery.refetch()}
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
        const result = await postMessage.mutateAsync({
          id: job.id,
          text: text || undefined,
          photo: sentPhoto,
        });
        if (!result.ok) throw new Error(result.error);
        await refreshJob();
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
          orderId={jobId}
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
            accessibilityLabel={`Job ${job.id}, ${status}`}
          >
            <Typography type="body-sm" color="muted" className="font-mono">
              {job.id}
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
                    {deletesOn}
                  </Typography>
                  .
                </Typography.Paragraph>
                <Chip size="sm" variant="soft" color="warning">
                  <Chip.Label>{daysLeft} days left</Chip.Label>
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
