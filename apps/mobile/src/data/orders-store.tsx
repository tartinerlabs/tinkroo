import { useCart } from "@mobile/data/cart";
import { colours } from "@mobile/data/mock";
import { toAppOrder } from "@mobile/data/orders";
import { useSaved } from "@mobile/data/saved";
import type { Order, Rating, ReportReason } from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { linkedModel, parseModelLink } from "@mobile/lib/model-link";
import { useTRPC } from "@mobile/lib/trpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NewRequestLine as RequestLine } from "@web/lib/data/types";
import type { SavedCardsSession } from "@web/lib/payments";
import { createContext, type ReactNode, use, useCallback } from "react";

// Orders come from the API (apps/web). Actions reject with a message to show.

type OrdersStore = {
  orders: Order[];
  /** True until the first load finishes. */
  isPending: boolean;
  /** Set when loading failed; "UNAUTHORIZED" when no one is logged in. */
  error?: { code?: string; message: string };
  refetch: () => Promise<{ isError: boolean }>;
  /**
   * Refetches once the orders have loaded, for a screen gaining focus. Does
   * nothing before that, so a login or connection error stays put. Never
   * changes, so it can be an effect.
   */
  refetchOnFocus: () => void;
  /** Sends the cart as one request to the chosen makers. Returns the new order's id. */
  send: (
    lines: RequestLine[],
    ownerIds: string[],
    postalCode: string,
  ) => Promise<string>;
  cancel: (orderId: string) => Promise<void>;
  /** The customer confirms they collected every piece. */
  confirmCollected: (orderId: string) => Promise<void>;
  /** Sends an expired or released order to new makers (next round). */
  resend: (
    orderId: string,
    ownerIds: string[],
    postalCode: string,
  ) => Promise<void>;
  /** Refreshes unread counts after the chat was opened. */
  markRead: (orderId: string) => void;
  /** Text, a photo (an image data URL), or both. */
  sendMessage: (orderId: string, text: string, photo?: string) => Promise<void>;
  /** Rates the maker of a collected order, once. */
  rate: (orderId: string, rating: Rating) => Promise<void>;
  /** Opens Stripe payment for the maker's price plus the fee; the server sets the amount. */
  startPayment: (orderId: string) => Promise<{
    clientSecret: string;
    publishableKey: string;
    /** Lets PaymentSheet show the cards they saved. */
    savedCards?: SavedCardsSession;
  }>;
  /** Re-reads the payment from Stripe once PaymentSheet closes. True when paid. */
  confirmPayment: (orderId: string) => Promise<boolean>;
  /** Turns down the maker's price, back to choosing makers. */
  declinePrice: (orderId: string) => Promise<void>;
  report: (
    orderId: string,
    reason: ReportReason,
    details?: string,
  ) => Promise<void>;
  /** Adds every line that came from a saved model back to the cart. Returns how many were added. */
  reorder: (orderId: string) => number;
};

const OrdersContext = createContext<OrdersStore | null>(null);

/** Mutations return a result instead of throwing; turn failures into errors. */
const orThrow = (result: { ok: true } | { ok: false; error: string }) => {
  if (!result.ok) throw new Error(result.error);
};

export function OrdersProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const cart = useCart();
  const saved = useSaved();
  const list = useQuery(trpc.orders.list.queryOptions());
  const session = authClient.useSession();
  const loggedIn = !!session.data?.user;
  // Only for the person logged in: the list may be a copy from this phone.
  const orders = (loggedIn ? (list.data ?? []) : []).flatMap(
    (o) => toAppOrder(o, saved.models) ?? [],
  );
  // The query's own refetch never changes; its result object does.
  const { refetch: refetchList } = list;
  const refetchOnFocus = useCallback(() => {
    const loaded = queryClient.getQueryData(trpc.orders.list.queryKey());
    // Joins a fetch already running instead of starting over.
    if (loaded) refetchList({ cancelRefetch: false });
  }, [queryClient, trpc, refetchList]);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.orders.pathKey() });
  const sendOrder = useMutation(trpc.orders.send.mutationOptions());
  const chooseAgain = useMutation(trpc.orders.chooseAgain.mutationOptions());
  const cancelOrder = useMutation(trpc.orders.cancel.mutationOptions());
  const postMessage = useMutation(trpc.orders.sendMessage.mutationOptions());
  const rateOrder = useMutation(trpc.orders.rate.mutationOptions());
  const collectOrder = useMutation(
    trpc.orders.confirmCollected.mutationOptions(),
  );
  const startOrderPayment = useMutation(
    trpc.orders.startPayment.mutationOptions(),
  );
  const confirmOrderPayment = useMutation(
    trpc.orders.confirmPayment.mutationOptions(),
  );
  const declineOrderPrice = useMutation(
    trpc.orders.declinePrice.mutationOptions(),
  );
  const reportOrder = useMutation(trpc.orders.report.mutationOptions());

  const store: OrdersStore = {
    orders,
    isPending: list.isPending || (!loggedIn && session.isPending),
    error: list.error
      ? { code: list.error.data?.code, message: list.error.message }
      : undefined,
    refetch: () => refetchList(),
    refetchOnFocus,
    send: async (lines, ownerIds, postalCode) => {
      const result = await sendOrder.mutateAsync({
        lines,
        ownerIds,
        postalCode,
      });
      if (!result.ok) throw new Error(result.error);
      await refresh();
      return result.data.id;
    },
    cancel: async (orderId) => {
      orThrow(await cancelOrder.mutateAsync({ id: orderId }));
      await refresh();
    },
    confirmCollected: async (orderId) => {
      orThrow(await collectOrder.mutateAsync({ id: orderId }));
      await refresh();
    },
    resend: async (orderId, ownerIds, postalCode) => {
      orThrow(
        await chooseAgain.mutateAsync({ id: orderId, ownerIds, postalCode }),
      );
      await refresh();
    },
    markRead: () => {
      refresh();
    },
    sendMessage: async (orderId, text, photo) => {
      orThrow(
        await postMessage.mutateAsync({
          id: orderId,
          text: text.trim() || undefined,
          photo,
        }),
      );
      await refresh();
    },
    rate: async (orderId, rating) => {
      orThrow(await rateOrder.mutateAsync({ id: orderId, ...rating }));
      await refresh();
    },
    startPayment: async (orderId) => {
      const result = await startOrderPayment.mutateAsync({ id: orderId });
      if (!result.ok) {
        await refresh();
        throw new Error(result.error);
      }
      return result.data;
    },
    confirmPayment: async (orderId) => {
      const result = await confirmOrderPayment.mutateAsync({ id: orderId });
      await refresh();
      if (!result.ok) throw new Error(result.error);
      return result.data.paid;
    },
    declinePrice: async (orderId) => {
      orThrow(await declineOrderPrice.mutateAsync({ id: orderId }));
      await refresh();
    },
    report: async (orderId, reason, details) => {
      orThrow(
        await reportOrder.mutateAsync({
          id: orderId,
          reason,
          details: details?.trim() || undefined,
        }),
      );
      await refresh();
    },
    reorder: (orderId) => {
      const order = orders.find((o) => o.id === orderId);
      let added = 0;
      for (const line of order?.lines ?? []) {
        const colourId = colours.find((c) => c.name === line.colour)?.id;
        // The saved model it came from, else the link it was sent with.
        const link = line.url ? parseModelLink(line.url) : null;
        const model =
          (line.modelId ? saved.get(line.modelId) : undefined) ??
          (link ? linkedModel(link, line.name) : undefined);
        if (!model || !colourId) continue;
        cart.upsert({
          modelId: model.id,
          model,
          material: line.material,
          colourId,
          qty: line.qty,
        });
        added += 1;
      }
      return added;
    },
  };

  return <OrdersContext value={store}>{children}</OrdersContext>;
}

export function useOrders() {
  const store = use(OrdersContext);
  if (!store) throw new Error("useOrders must be used inside OrdersProvider");
  return store;
}
