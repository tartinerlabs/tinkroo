import { useTRPCClient } from "@mobile/lib/trpc";
import {
  createRealtimeClient,
  type RealtimeClient,
  type SealedLiveQuery,
} from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import { useCallback, useEffect, useRef, useState } from "react";

/** React Native's WebSocket, which also takes headers. */
const NativeWebSocket = WebSocket as unknown as new (
  url: string,
  protocols: string | string[],
  options: { headers: Record<string, string> },
) => WebSocket;

/** The chat's latest message, from the live query sealed by orders.chatSignal. */
type Signal = { id: string };

type Props = {
  orderId: string;
  /** The newest message the screen shows. */
  lastId?: string;
  /** Called when a newer message arrives: refetch the chat. */
  onArrive: () => void;
};

/**
 * Refetches the chat when a message arrives, while the screen is open. Renders
 * nothing, and does nothing where Realtime isn't set up: the chat still
 * refetches on foreground and on push.
 */
export function LiveChat({ orderId, lastId, onArrive }: Props) {
  const trpcClient = useTRPCClient();
  const [client, setClient] = useState<RealtimeClient>();
  const [sealed, setSealed] = useState<SealedLiveQuery<Signal>>();
  const refreshQuery = useCallback(async () => {
    const query = await trpcClient.orders.chatSignal.mutate({ id: orderId });
    if (!query) throw new Error("Live updates aren't set up.");
    return query;
  }, [trpcClient, orderId]);

  useEffect(() => {
    const url = process.env.EXPO_PUBLIC_NEON_REALTIME_URL;
    if (!url) return;
    let cancelled = false;
    const realtime = createRealtimeClient({
      url,
      // Realtime only accepts the web app's origin; native WebSockets would
      // send the Realtime host's own
      webSocketFactory: (socketUrl, protocols) =>
        new NativeWebSocket(socketUrl, protocols, {
          headers: { origin: process.env.EXPO_PUBLIC_API_URL ?? "" },
        }),
    });
    trpcClient.orders.chatSignal.mutate({ id: orderId }).then(
      (query) => {
        if (cancelled || !query) return;
        setClient(realtime);
        setSealed(query);
      },
      () => {},
    );
    return () => {
      cancelled = true;
      realtime.close();
    };
  }, [trpcClient, orderId]);

  if (!client || !sealed) return null;
  return (
    <RealtimeProvider client={client}>
      <ChatSignal
        sealed={sealed}
        refreshQuery={refreshQuery}
        lastId={lastId}
        onArrive={onArrive}
      />
    </RealtimeProvider>
  );
}

function ChatSignal({
  sealed,
  refreshQuery,
  lastId,
  onArrive,
}: Omit<Props, "orderId"> & {
  sealed: SealedLiveQuery<Signal>;
  refreshQuery: () => Promise<SealedLiveQuery<Signal>>;
}) {
  const { data } = useLiveQuery(sealed, { refreshQuery });
  const loaded = data !== undefined;
  const latest = data?.[0]?.id;
  // What the screen shows. Updated before refetching, so one arrival is one refetch.
  const shownId = useRef(lastId);
  const arrive = useRef(onArrive);
  arrive.current = onArrive;

  useEffect(() => {
    if (!loaded || latest === shownId.current) return;
    shownId.current = latest;
    arrive.current();
  }, [loaded, latest]);

  return null;
}
