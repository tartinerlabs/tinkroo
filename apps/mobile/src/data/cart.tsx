import {
  fromCustomerModel,
  toCustomerModel,
  useAccountItems,
} from "@mobile/data/account-items";
import type { CartLine, Material } from "@mobile/data/types";
import { useTRPC } from "@mobile/lib/trpc";
import { usePersisted } from "@mobile/lib/use-persisted";
import { useMutation } from "@tanstack/react-query";
import type {
  CustomerCartLine,
  MaterialId,
  UploadedFile,
} from "@web/lib/data/types";
import { createContext, type ReactNode, use, useEffect, useRef } from "react";

const toCartLine = (line: CustomerCartLine): CartLine => ({
  modelId: line.model.id,
  model: fromCustomerModel(line.model),
  material: line.material.toUpperCase() as Material,
  colourId: line.colourId,
  qty: line.quantity,
  note: line.note,
  file: line.file,
  measure: line.measure,
});

const toCustomerLine = (line: CartLine) => ({
  model: toCustomerModel(line.model),
  material: line.material.toLowerCase() as MaterialId,
  colourId: line.colourId,
  quantity: line.qty,
  note: line.note,
  file: line.file,
});

// Logged out, the cart stays on this phone, like Saved, and is merged into
// the account at login. Sending it to Makers needs the account.

type CartStore = {
  lines: CartLine[];
  /** False until the cart has been read. */
  isLoaded: boolean;
  /** Set when the account's cart couldn't be loaded. */
  isError: boolean;
  refetch: () => void;
  upsert: (line: CartLine) => void;
  setQty: (modelId: string, qty: number) => void;
  setFile: (modelId: string, file: UploadedFile) => void;
  remove: (modelId: string) => void;
  /** Empties the cart in the account, e.g. once it was sent to makers. */
  clear: () => void;
};

const CartContext = createContext<CartStore | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const account = useAccountItems();
  // Added while logged out, kept on this phone until login.
  const [local, setLocal, isLocalLoaded] = usePersisted<CartLine[]>(
    "cart-lines-v1",
    [],
  );
  // One scope sends the cart's changes one after another. At once, a quantity
  // could reach the server before the line it changes.
  const saveOptions = { ...account.saveOptions, scope: { id: "cart" } };
  const upsertLine = useMutation(
    trpc.customer.upsertLine.mutationOptions({
      ...saveOptions,
      onSuccess: (result, line) => {
        account.saveOptions.onSuccess(result);
        // The account has the line now, so a copy left on this phone goes.
        if (result.ok)
          setLocal((current) =>
            current.filter((l) => l.modelId !== line.model.id),
          );
      },
    }),
  );
  const setQuantity = useMutation(
    trpc.customer.setQuantity.mutationOptions(saveOptions),
  );
  const setLineFile = useMutation(
    trpc.customer.setLineFile.mutationOptions(saveOptions),
  );
  const removeLine = useMutation(
    trpc.customer.removeLine.mutationOptions(saveOptions),
  );
  const clearCart = useMutation(
    trpc.customer.clearCart.mutationOptions(saveOptions),
  );
  const { mutateAsync: mergeAsync } = useMutation(
    trpc.customer.merge.mutationOptions(account.mergeOptions),
  );
  const { userId } = account;
  // Tried once per login, so a failed merge doesn't repeat on every render.
  const mergedFor = useRef<string>(undefined);

  // At login, the cart on this phone moves into the account.
  useEffect(() => {
    // Forgotten at logout, so the next login merges again.
    if (!userId) mergedFor.current = undefined;
    if (!userId || !isLocalLoaded || local.length === 0) return;
    if (mergedFor.current === userId) return;
    mergedFor.current = userId;
    const sent = local;
    mergeAsync({ saved: [], cart: sent.map(toCustomerLine) })
      .then((result) => {
        // Kept on a failure, to try again at the next login or launch.
        if (result.ok)
          setLocal((current) => current.filter((l) => !sent.includes(l)));
      })
      .catch(() => {});
  }, [userId, isLocalLoaded, local, mergeAsync, setLocal]);

  const synced = account.items?.cart.map(toCartLine) ?? [];
  const onlyLocal = local.filter(
    (p) => !synced.some((l) => l.modelId === p.modelId),
  );
  // Until the merge finishes, lines from this phone still show.
  const lines = [...synced, ...onlyLocal];

  // Lines the merge at login left on this phone. The account doesn't have them,
  // so changing one saves the whole line. A ref, because a file is set once its
  // upload ends, and the line may have changed or gone by then.
  const leftovers = useRef<CartLine[]>([]);
  useEffect(() => {
    leftovers.current = account.items ? onlyLocal : [];
  });
  const leftover = (modelId: string) =>
    leftovers.current.find((l) => l.modelId === modelId);

  const changeCart = (
    change: (cart: CustomerCartLine[]) => CustomerCartLine[],
  ) => account.update((items) => ({ ...items, cart: change(items.cart) }));

  const store: CartStore = {
    lines,
    isLoaded: account.loggedIn
      ? !account.isPending
      : !account.isSessionPending && isLocalLoaded,
    isError: account.isError,
    refetch: account.refetch,
    upsert: (line) => {
      if (!account.loggedIn) {
        setLocal((current) => [
          ...current.filter((l) => l.modelId !== line.modelId),
          line,
        ]);
        return;
      }
      const customerLine = toCustomerLine(line);
      const next = {
        ...customerLine,
        model: { ...customerLine.model, image: line.model.image },
      };
      changeCart((current) =>
        current.some((l) => l.model.id === line.modelId)
          ? current.map((l) =>
              // A line saved without a file keeps the one it has
              l.model.id === line.modelId
                ? { ...next, file: next.file ?? l.file }
                : l,
            )
          : [...current, next],
      );
      upsertLine.mutate(customerLine);
    },
    setQty: (modelId, qty) => {
      const quantity = Math.max(1, Math.min(20, qty));
      if (!account.loggedIn) {
        setLocal((current) =>
          current.map((l) =>
            l.modelId === modelId ? { ...l, qty: quantity } : l,
          ),
        );
        return;
      }
      const line = leftover(modelId);
      if (line) {
        store.upsert({ ...line, qty: quantity });
        return;
      }
      changeCart((current) =>
        current.map((l) => (l.model.id === modelId ? { ...l, quantity } : l)),
      );
      setQuantity.mutate({ modelId, quantity });
    },
    setFile: (modelId, file) => {
      const line = leftover(modelId);
      if (line) {
        store.upsert({ ...line, file });
        return;
      }
      changeCart((current) =>
        current.map((l) => (l.model.id === modelId ? { ...l, file } : l)),
      );
      setLineFile.mutate({ modelId, file });
    },
    remove: (modelId) => {
      setLocal((current) => current.filter((l) => l.modelId !== modelId));
      if (!account.loggedIn) return;
      changeCart((current) => current.filter((l) => l.model.id !== modelId));
      removeLine.mutate({ modelId });
    },
    clear: () => {
      setLocal(() => []);
      if (!account.loggedIn) return;
      changeCart(() => []);
      clearCart.mutate();
    },
  };

  return <CartContext value={store}>{children}</CartContext>;
}

export function useCart() {
  const store = use(CartContext);
  if (!store) throw new Error("useCart must be used inside CartProvider");
  return store;
}
