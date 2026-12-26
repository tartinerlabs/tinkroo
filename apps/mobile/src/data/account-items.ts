import { models } from "@mobile/data/mock";
import type { SavedModel } from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CustomerItems, CustomerModel } from "@web/lib/data/types";

// Saved, the cart and the pickup postal code are kept in the account, so the
// app and the web show the same. Logged out, Saved stays on this phone and is
// merged into the account at login.

/** "118 × 64 × 40 mm" -> [118, 64, 40]. Undefined when the size is unknown. */
export const sizeMm = (size?: string) => {
  const [w, d, h] = size?.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  return w && d && h ? ([w, d, h] as [number, number, number]) : undefined;
};

/** Only what the account keeps of a model. */
export const toCustomerModel = (m: SavedModel): CustomerModel => ({
  id: m.id,
  name: m.name,
  source: m.source,
  url: m.url,
  hex: m.hex,
  sizeMm: sizeMm(m.size),
  fileCount: m.parts,
});

/** A model from the account. Sample models get their photo and estimates back. */
export function fromCustomerModel(
  m: CustomerModel &
    Partial<Pick<SavedModel, "image" | "savedAt" | "photoKey">>,
): SavedModel {
  const sample = models.find((s) => s.id === m.id);
  return {
    ...sample,
    id: m.id,
    name: m.name,
    source: m.source,
    url: m.url,
    hex: m.hex,
    image: m.image ?? sample?.image,
    size: m.sizeMm ? `${m.sizeMm.join(" × ")} mm` : sample?.size,
    parts: m.fileCount ?? sample?.parts,
    savedAt: m.savedAt,
    photoKey: m.photoKey,
  };
}

/**
 * The signed-in account's Saved, cart and postal code, and a way to change the
 * cached copy at once while a save runs. Undefined data when logged out.
 * After the last running save, the account's copy is fetched again, so a
 * failed save is undone. `saveOptions` also says so in a toast.
 */
export function useAccountItems() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: session, isPending: isSessionPending } =
    authClient.useSession();
  const loggedIn = !!session?.user;
  const queryKey = trpc.customer.items.queryKey();
  const query = useQuery({
    ...trpc.customer.items.queryOptions(),
    enabled: loggedIn,
  });

  const update = (change: (items: CustomerItems) => CustomerItems) => {
    queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData(queryKey, (items) => items && change(items));
  };
  // Counts only these saves: a chat message or an upload must not hold it up.
  const meta = { isAccountSave: true };
  const settle = () => {
    // Checked once this save is no longer pending. Saves answered in one batch
    // settle together, and each would still see the others.
    setTimeout(() => {
      const saving = queryClient.isMutating({
        predicate: (mutation) => !!mutation.meta?.isAccountSave,
      });
      if (saving === 0) queryClient.invalidateQueries({ queryKey });
    });
  };
  // One id, so several failed saves show one toast.
  const saveFailed = (label: string) =>
    toast.show({ id: "save-failed", label });

  return {
    loggedIn,
    userId: session?.user?.id,
    isSessionPending,
    items: loggedIn ? query.data : undefined,
    isPending: loggedIn && query.isPending,
    /** The account's items never loaded, so there is nothing to show. */
    isError: loggedIn && query.isLoadingError,
    /** The last fetch failed, so the items shown may be an old copy. */
    isFetchError: loggedIn && query.isError,
    isFetching: query.isFetching,
    refetch: () => {
      query.refetch();
    },
    update,
    // Both are passed to useMutation, not mutate: mutate's callbacks run only
    // for the latest of several saves.
    mergeOptions: { meta, onSettled: settle },
    saveOptions: {
      meta,
      onSettled: settle,
      onSuccess: (result: { ok: true } | { ok: false; error: string }) => {
        if (!result.ok) saveFailed(result.error);
      },
      onError: () =>
        saveFailed(
          "Couldn't save that change. Check your connection and try again.",
        ),
    },
  };
}
