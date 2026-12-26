import { Button } from "@expo/ui";
import { BlockMenu } from "@mobile/components/block-menu";
import { Host } from "@mobile/components/host";
import { SetupFallback } from "@mobile/components/maker-setup";
import { OrderChat, useChatScreen } from "@mobile/components/order-chat";
import { dayLabel, jobStatusName } from "@mobile/data/jobs";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useThemeColor } from "heroui-native";
import { EmptyState } from "heroui-native-pro";
import { useEffect, useRef } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

/** Whole days left until a time, never below 0. */
const daysUntil = (iso: string) =>
  Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000));

/** The Maker's chat with a job's customer, as the customer's order chat. */
export default function JobChatScreen() {
  // The days left are counted from now, so they're worked out on every render.
  "use no memo";
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const queryClient = useQueryClient();
  const accent = useThemeColor("accent");
  const muted = useThemeColor("muted");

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

  const screen = useChatScreen(chatQuery.data);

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

  const send = async (text: string, photo?: string) => {
    const result = await postMessage.mutateAsync({
      id: job.id,
      text: text || undefined,
      photo,
    });
    if (!result.ok) throw new Error(result.error);
    await refreshJob();
  };

  return (
    <OrderChat
      orderId={jobId}
      header={header}
      name={ownerFirstName}
      code={job.id}
      codeLabel={`Job ${job.id}`}
      status={status}
      chat={chat}
      state={chat.state}
      deletesOn={deletesOn}
      daysLeft={daysLeft}
      isBlocked={isBlocked}
      screen={screen}
      onArrive={() => chatQuery.refetch()}
      onSend={send}
    />
  );
}
