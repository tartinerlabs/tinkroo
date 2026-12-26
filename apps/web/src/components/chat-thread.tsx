"use client";

import { Separator, toast } from "@heroui/react";
import {
  ChatAttachment,
  ChatAttachmentGroup,
  ChatAttachmentInput,
  ChatConversation,
  ChatMessage,
  PromptInput,
  useChatConversation,
} from "@heroui-pro/react";
import {
  createRealtimeClient,
  type RealtimeClient,
  type SealedLiveQuery,
} from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import { isRedirect } from "@web/components/is-redirect";
import { restoreDraft } from "@web/components/restore-draft";
import type { ActionResult, ChatMessage as Message } from "@web/lib/data/types";
import { formatDateTime } from "@web/lib/format";
import { shrinkPhoto } from "@web/lib/shrink-photo";
import { ArrowUp, ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  startTransition as startBackgroundTransition,
  useCallback,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";

/** The chat's latest message, from the live query sealed by orders.chatSignal. */
type Signal = { id: string };

/** Seals the chat's live query through the tRPC route. Null without Realtime. */
async function sealChatSignal(
  id: string,
): Promise<SealedLiveQuery<Signal> | null> {
  const res = await fetch("/api/trpc/orders.chatSignal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(`Couldn't open live updates (${res.status})`);
  const body: { result: { data: SealedLiveQuery<Signal> | null } } =
    await res.json();
  return body.result.data;
}

/**
 * Reloads the chat when a message arrives, while the page is open. Renders
 * nothing, and does nothing where Realtime isn't set up.
 */
function LiveChat({ threadId, lastId }: { threadId: string; lastId?: string }) {
  const [client, setClient] = useState<RealtimeClient>();
  const [sealed, setSealed] = useState<SealedLiveQuery<Signal>>();
  const refreshQuery = useCallback(async () => {
    const query = await sealChatSignal(threadId);
    if (!query) throw new Error("Live updates aren't set up.");
    return query;
  }, [threadId]);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_NEON_REALTIME_URL;
    if (!url) return;
    let cancelled = false;
    const realtime = createRealtimeClient({ url });
    sealChatSignal(threadId).then(
      (query) => {
        if (cancelled || !query) return;
        setClient(realtime);
        setSealed(query);
      },
      // Without live updates the chat still refreshes when the tab is shown
      () => {},
    );
    return () => {
      cancelled = true;
      realtime.close();
    };
  }, [threadId]);

  if (!client || !sealed) return null;
  return (
    <RealtimeProvider client={client}>
      <ChatSignal sealed={sealed} refreshQuery={refreshQuery} lastId={lastId} />
    </RealtimeProvider>
  );
}

function ChatSignal({
  sealed,
  refreshQuery,
  lastId,
}: {
  sealed: SealedLiveQuery<Signal>;
  refreshQuery: () => Promise<SealedLiveQuery<Signal>>;
  lastId?: string;
}) {
  const router = useRouter();
  const { data } = useLiveQuery(sealed, { refreshQuery });
  const loaded = data !== undefined;
  const latest = data?.[0]?.id;
  // What the page shows. Updated before refreshing, so one arrival is one refresh.
  const shownId = useRef(lastId);

  useEffect(() => {
    if (!loaded || latest === shownId.current) return;
    shownId.current = latest;
    router.refresh();
  }, [loaded, latest, router]);

  return null;
}

type Props = {
  /** The job or order id, passed to `send`. */
  threadId: string;
  /** A server action that sends a message or a photo. */
  send: (id: string, text: string, photo?: string) => Promise<ActionResult>;
  /** A server action that marks the other person's messages read. */
  markRead: (id: string) => Promise<ActionResult>;
  messages: Message[];
  firstUnreadId?: string;
  /** The other person's first name. */
  otherName: string;
  canSend: boolean;
  readOnly: boolean;
  emptyText: string;
};

/** The message log and, while the chat is open, the composer. Used by Makers and customers. */
export function ChatThread({
  threadId,
  send: sendMessage,
  markRead,
  messages,
  firstUnreadId,
  otherName,
  canSend,
  readOnly,
  emptyText,
}: Props) {
  const [draft, setDraft] = useState("");
  /** The picked photo, shrunk to a JPEG data URL. */
  const [photo, setPhoto] = useState<string>();
  const [shown, addShown] = useOptimistic(messages, (state, sent: Message) => [
    ...state,
    sent,
  ]);
  const [isPending, startTransition] = useTransition();

  // Opening the chat reads the other person's messages. Outside the send
  // transition, so the composer doesn't show as busy.
  useEffect(() => {
    if (!firstUnreadId) return;
    startBackgroundTransition(async () => {
      // They stay unread, and are marked read the next time the chat opens
      await markRead(threadId).catch(() => {});
    });
  }, [firstUnreadId, markRead, threadId]);

  const unreadAt = firstUnreadId
    ? shown.findIndex((m) => m.id === firstUnreadId)
    : -1;
  const unreadCount =
    unreadAt < 0
      ? 0
      : shown.slice(unreadAt).filter((m) => m.kind === "theirs").length;

  const send = () => {
    const text = draft.trim();
    if ((!text && !photo) || isPending) return;
    const sentPhoto = photo;
    setDraft("");
    setPhoto(undefined);
    // Keep what they wrote, then and since, so nothing is lost
    const failed = (message: string) => {
      setDraft((typed) => restoreDraft(text, typed));
      setPhoto((picked) => picked ?? sentPhoto);
      toast.danger(message);
    };
    startTransition(async () => {
      addShown({
        id: `pending-${Date.now()}`,
        kind: "mine",
        text: text || undefined,
        photo: sentPhoto,
        at: new Date().toISOString(),
      });
      try {
        const result = await sendMessage(threadId, text, sentPhoto);
        if (!result.ok) failed(result.error);
      } catch (e) {
        if (isRedirect(e)) throw e;
        failed(
          "Your message didn't send. Check your connection and try again.",
        );
      }
    });
  };

  return (
    <>
      {canSend && <LiveChat threadId={threadId} lastId={messages.at(-1)?.id} />}
      <ChatConversation
        aria-label={`Chat with ${otherName}${readOnly ? ", read-only" : ""}`}
        initial="instant"
        className="min-h-0 flex-1"
      >
        <ChatConversation.Content className="max-w-none gap-4 p-6">
          {shown.length === 0 && (
            <p className="my-auto text-center text-sm text-muted">
              {emptyText}
            </p>
          )}
          {shown.map((m, i) => (
            <div key={m.id} className="contents">
              {i === unreadAt && unreadCount > 0 && (
                <div className="flex items-center gap-2 text-xs font-medium text-muted">
                  <Separator className="flex-1" />
                  <span className="font-mono tabular-nums">
                    {unreadCount} new
                  </span>
                  <Separator className="flex-1" />
                </div>
              )}
              <MessageRow message={m} otherName={otherName} />
            </div>
          ))}
        </ChatConversation.Content>
        <ScrollOnSend last={shown.at(-1)} />
      </ChatConversation>

      {canSend && (
        <div className="shrink-0 border-t border-separator px-4 pt-4 pb-4">
          <PromptInput
            layout="inline"
            value={draft}
            onValueChange={setDraft}
            onSubmit={send}
            status={isPending ? "submitted" : "ready"}
            lockInputOnRun={false}
          >
            <ChatAttachmentInput
              accept="image/*"
              multiple={false}
              onFilesSelected={async (files) => {
                const file = files[0];
                if (!file) return;
                try {
                  setPhoto(await shrinkPhoto(file));
                } catch {
                  toast.danger("Couldn't add that photo. Try another one.");
                }
              }}
            >
              <PromptInput.Shell>
                <PromptInput.Content>
                  {photo && (
                    <PromptInput.Attachments>
                      <ChatAttachmentGroup>
                        <ChatAttachment
                          mimeType="image/jpeg"
                          name="Photo to send"
                          src={photo}
                        >
                          <ChatAttachment.Preview />
                          <ChatAttachment.Remove
                            aria-label="Remove photo"
                            onPress={() => setPhoto(undefined)}
                          />
                        </ChatAttachment>
                      </ChatAttachmentGroup>
                    </PromptInput.Attachments>
                  )}
                  <PromptInput.TextArea
                    aria-label={`Message ${otherName}`}
                    placeholder={`Message ${otherName}`}
                  />
                </PromptInput.Content>
                <PromptInput.Toolbar>
                  <PromptInput.ToolbarStart>
                    <ChatAttachmentInput.Trigger
                      render={(triggerProps) => (
                        <PromptInput.Action
                          {...triggerProps}
                          aria-label="Add a photo"
                          tooltip="Add a photo"
                        >
                          <ImagePlus aria-hidden className="size-4" />
                        </PromptInput.Action>
                      )}
                    />
                  </PromptInput.ToolbarStart>
                  <PromptInput.ToolbarEnd>
                    <PromptInput.Send
                      aria-label="Send"
                      isDisabled={isPending || (!draft.trim() && !photo)}
                    >
                      <ArrowUp aria-hidden className="size-4" />
                    </PromptInput.Send>
                  </PromptInput.ToolbarEnd>
                </PromptInput.Toolbar>
              </PromptInput.Shell>
            </ChatAttachmentInput>
          </PromptInput>
        </div>
      )}
    </>
  );
}

/** Bring the view back to the latest message after sending one. */
function ScrollOnSend({ last }: { last?: Message }) {
  const { scrollToBottom } = useChatConversation();
  useEffect(() => {
    if (last?.kind === "mine") scrollToBottom();
  }, [last, scrollToBottom]);
  return null;
}

function MessageRow({
  message: m,
  otherName,
}: {
  message: Message;
  otherName: string;
}) {
  if (m.kind === "system") {
    return <p className="my-1 text-center text-sm text-muted">{m.text}</p>;
  }

  const time = (
    <span className="font-mono text-xs text-muted tabular-nums">
      {m.id.startsWith("pending-") ? "Sending…" : formatDateTime(m.at)}
    </span>
  );
  const photo = m.photo && (
    <ChatMessage.Media>
      {/* A short-lived signed link, so not through next/image */}
      {/* biome-ignore lint/performance/noImgElement: signed private link */}
      <img
        src={m.photo}
        alt={m.kind === "mine" ? "Your photo" : `Photo from ${otherName}`}
        className="w-64 max-w-full rounded-xl bg-default object-cover"
      />
    </ChatMessage.Media>
  );

  if (m.kind === "mine") {
    return (
      <ChatMessage.User className="gap-1">
        {photo}
        {m.text && (
          <ChatMessage.Bubble className="max-w-md">
            <ChatMessage.Content>{m.text}</ChatMessage.Content>
          </ChatMessage.Bubble>
        )}
        {time}
      </ChatMessage.User>
    );
  }

  return (
    <ChatMessage.Assistant>
      <ChatMessage.Avatar alt={otherName} fallback={otherName[0]} />
      <ChatMessage.Body className="items-start gap-1">
        {photo}
        {m.text && (
          <ChatMessage.Bubble className="max-w-md">
            <ChatMessage.Content>{m.text}</ChatMessage.Content>
          </ChatMessage.Bubble>
        )}
        {time}
      </ChatMessage.Body>
    </ChatMessage.Assistant>
  );
}
