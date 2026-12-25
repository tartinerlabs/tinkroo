import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { Query, QueryClient } from "@tanstack/react-query";
import type { PersistQueryClientProviderProps } from "@tanstack/react-query-persist-client";
import { TRPCClientError } from "@trpc/client";
import Storage from "expo-sqlite/kv-store";
import * as Updates from "expo-updates";

/**
 * How long the copy on this phone is used for. The query client's gcTime must
 * be at least this, or the restored queries are dropped early.
 */
export const PERSIST_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/**
 * The queries kept on this phone, so a cold start shows the last data while it
 * refetches. The storage isn't encrypted: only add what may be kept that way,
 * so no chats, cards, Maker setup or customers' details. Orders do include what
 * was paid: without it, a paid order would ask for payment again.
 */
const PERSISTED = new Set([
  "customer.items",
  "orders.list",
  "notifications.list",
  "maker.counts",
]);

/**
 * Never in the copy: postal codes, the customer's and the Maker's, and the
 * code that proves whose order it is at pickup. They are missing until the
 * first refetch, so screens must allow for that.
 */
const LEFT_OUT = new Set(["postalCode", "collectionCode"]);

/** A tRPC key starts with the path, e.g. ["orders", "list"]. */
const isPersisted = ({ queryKey: [path] }: Query) =>
  Array.isArray(path) && PERSISTED.has(path.join("."));

const persister = createAsyncStoragePersister({
  storage: Storage,
  key: "query-cache",
  // A failed refetch keeps the last data, so it is saved as if it hadn't failed.
  serialize: (client) =>
    JSON.stringify(
      {
        ...client,
        clientState: {
          ...client.clientState,
          queries: client.clientState.queries.map((query) => ({
            ...query,
            state: {
              ...query.state,
              status: "success",
              error: null,
              fetchFailureCount: 0,
              fetchFailureReason: null,
            },
          })),
        },
      },
      (key, value) => (LEFT_OUT.has(key) ? undefined : value),
    ),
});

export const persistOptions: PersistQueryClientProviderProps["persistOptions"] =
  {
    persister,
    maxAge: PERSIST_MAX_AGE,
    // A new version may expect other data, so it starts without the old copy.
    buster: Updates.updateId ?? "",
    dehydrateOptions: {
      // By data, not by status: the default drops a query whose refetch failed,
      // so one launch without a connection would delete the copy.
      shouldDehydrateQuery: (query) => {
        const { data, dataUpdatedAt, error } = query.state;
        const isLoggedOut =
          error instanceof TRPCClientError &&
          error.data?.code === "UNAUTHORIZED";
        return (
          isPersisted(query) &&
          data !== undefined &&
          !isLoggedOut &&
          Date.now() - dataUpdatedAt < PERSIST_MAX_AGE
        );
      },
      shouldDehydrateMutation: () => false,
    },
  };

/**
 * Forgets the persisted queries, in memory and on this phone. The query client
 * alone would only empty the copy a second later. Resetting also cancels a
 * request still running, whose answer would otherwise be saved after a logout.
 */
export async function removePersistedQueries(queryClient: QueryClient) {
  queryClient.resetQueries({
    // One that already failed stays as it is, e.g. asking to log in.
    predicate: (query) =>
      isPersisted(query) &&
      (query.state.data !== undefined || query.state.fetchStatus !== "idle"),
  });
  await persister.removeClient();
}
