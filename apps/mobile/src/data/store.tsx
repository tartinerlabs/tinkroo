import { colours, models } from "@mobile/data/mock";
import { toAppOrder } from "@mobile/data/orders";
import type {
  CartLine,
  Material,
  Order,
  Rating,
  ReportReason,
  SavedModel,
} from "@mobile/data/types";
import { authClient } from "@mobile/lib/auth-client";
import { linkedModel, parseModelLink } from "@mobile/lib/model-link";
import { photoFromFile } from "@mobile/lib/photo";
import { useTRPC } from "@mobile/lib/trpc";
import { useToast } from "@mobile/lib/use-toast";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CustomerCartLine,
  CustomerItems,
  CustomerModel,
  CustomerSavedModel,
  MaterialId,
  NewRequestLine as RequestLine,
  UploadedFile,
} from "@web/lib/data/types";
import type { SavedCardsSession } from "@web/lib/payments";
import { fetch } from "expo/fetch";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

/**
 * Loads a JSON value kept on this phone and saves every change back.
 * `isLoaded` stays false until the first read finishes, so screens can wait
 * instead of flashing the empty state.
 */
function usePersisted<T>(
  key: string,
  initial: T,
  storage: {
    getItemAsync: (key: string) => Promise<string | null>;
    setItemAsync: (key: string, value: string) => Promise<void>;
  } = Storage,
) {
  const [value, setValue] = useState(initial);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    storage
      .getItemAsync(key)
      .then((stored) => {
        if (active && stored) setValue(JSON.parse(stored) as T);
      })
      // A missing or unreadable value starts from `initial`.
      .catch(() => {})
      .finally(() => active && setIsLoaded(true));
    return () => {
      active = false;
    };
  }, [key, storage]);

  const update = (next: (current: T) => T) =>
    setValue((current) => {
      const result = next(current);
      storage.setItemAsync(key, JSON.stringify(result)).catch(() => {});
      return result;
    });

  return [value, update, isLoaded] as const;
}

// Saved, the cart and the pickup postal code are kept in the account, so the
// app and the web show the same. Logged out, Saved stays on this phone and is
// merged into the account at login.

/** "118 × 64 × 40 mm" -> [118, 64, 40]. Undefined when the size is unknown. */
export const sizeMm = (size?: string) => {
  const [w, d, h] = size?.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  return w && d && h ? ([w, d, h] as [number, number, number]) : undefined;
};

/** Only what the account keeps of a model. */
const toCustomerModel = (m: SavedModel): CustomerModel => ({
  id: m.id,
  name: m.name,
  source: m.source,
  url: m.url,
  hex: m.hex,
  sizeMm: sizeMm(m.size),
  fileCount: m.parts,
});

/** A model from the account. Sample models get their photo and estimates back. */
function fromCustomerModel(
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

/**
 * The signed-in account's Saved, cart and postal code, and a way to change the
 * cached copy at once while a save runs. Undefined data when logged out.
 * After the last running save, the account's copy is fetched again, so a
 * failed save is undone. `saveOptions` also says so in a toast.
 */
function useAccountItems() {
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

type SavedStore = {
  /** Newest first. */
  models: SavedModel[];
  /** False until the saved list has been read. */
  isLoaded: boolean;
  /** Set when the account's saved list couldn't be loaded. */
  isError: boolean;
  refetch: () => void;
  /** Adds a model to Saved. Returns false when it was already there. */
  add: (model: SavedModel) => boolean;
  remove: (modelId: string) => void;
  /** Puts a removed model back where it was (Undo). */
  restore: (model: SavedModel, index: number) => void;
  /** Renames a saved model, up to 80 characters. A blank name is ignored. */
  rename: (modelId: string, name: string) => void;
  /** Sets the customer's own photo (an image data URL) of a saved model. */
  setImage: (modelId: string, image: string) => void;
  /** Empties Saved. Only the developer screen uses it. */
  clear: () => void;
  has: (modelId: string) => boolean;
  /** Finds a model by id: Saved first, then the sample and ordered models. */
  get: (modelId: string) => SavedModel | undefined;
};

const SavedContext = createContext<SavedStore | null>(null);

/** Longest model name, as when pasting a link. */
const MAX_NAME = 80;

/** A photo kept on this phone, as an image data URL the account can take. */
async function localPhoto(image?: string) {
  if (!image || /^https?:/.test(image)) return undefined;
  if (image.startsWith("data:")) return image;
  // Photos picked before account sync were kept as files on this phone.
  return photoFromFile(image).catch(() => undefined);
}

export function SavedProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const account = useAccountItems();
  // Saved while logged out. A new key: the old "saved-models" held ids of
  // mock models only.
  const [local, setLocal, isLocalLoaded] = usePersisted<SavedModel[]>(
    "saved-models-v2",
    [],
  );
  const save = useMutation(
    trpc.customer.save.mutationOptions(account.saveOptions),
  );
  const unsave = useMutation(
    trpc.customer.unsave.mutationOptions(account.saveOptions),
  );
  const rename = useMutation(
    trpc.customer.rename.mutationOptions(account.saveOptions),
  );
  const setPhoto = useMutation(
    trpc.customer.setPhoto.mutationOptions(account.saveOptions),
  );
  const { mutateAsync: mergeAsync } = useMutation(
    trpc.customer.merge.mutationOptions(account.mergeOptions),
  );
  const { userId } = account;
  // Tried once per login, so a failed merge doesn't repeat on every render.
  const mergedFor = useRef<string>(undefined);

  // At login, what was saved on this phone moves into the account.
  useEffect(() => {
    // Forgotten at logout, so the next login merges again.
    if (!userId) mergedFor.current = undefined;
    if (!userId || !isLocalLoaded || local.length === 0) return;
    if (mergedFor.current === userId) return;
    mergedFor.current = userId;
    Promise.all(
      local.map(async (m) => ({
        ...toCustomerModel(m),
        photo: await localPhoto(m.image),
        savedAt: m.savedAt,
      })),
    )
      .then((saved) => mergeAsync({ saved, cart: [] }))
      .then((result) => {
        if (result.ok) setLocal(() => []);
      })
      .catch(() => {});
  }, [userId, isLocalLoaded, local, mergeAsync, setLocal]);

  const synced = account.items?.saved.map(fromCustomerModel);
  // Until the merge finishes, models saved on this phone still show.
  const saved = account.loggedIn
    ? [
        ...local.filter((m) => !synced?.some((s) => s.id === m.id)),
        ...(synced ?? []),
      ]
    : local;

  const changeSaved = (
    change: (saved: CustomerSavedModel[]) => CustomerSavedModel[],
  ) => account.update((items) => ({ ...items, saved: change(items.saved) }));

  const toSynced = (model: SavedModel): CustomerSavedModel => ({
    ...toCustomerModel(model),
    image: model.image,
    photoKey: model.photoKey,
    savedAt: model.savedAt ?? new Date().toISOString(),
  });

  const store: SavedStore = {
    models: saved,
    isLoaded: account.loggedIn
      ? !account.isPending
      : !account.isSessionPending && isLocalLoaded,
    isError: account.isError,
    refetch: account.refetch,
    add: (model) => {
      if (saved.some((m) => m.id === model.id)) return false;
      if (!account.loggedIn) {
        setLocal((current) =>
          current.some((m) => m.id === model.id)
            ? current
            : [{ ...model, savedAt: new Date().toISOString() }, ...current],
        );
        return true;
      }
      changeSaved((current) => [toSynced(model), ...current]);
      save.mutate(toCustomerModel(model));
      return true;
    },
    remove: (modelId) => {
      if (!account.loggedIn) {
        setLocal((current) => current.filter((m) => m.id !== modelId));
        return;
      }
      changeSaved((current) => current.filter((m) => m.id !== modelId));
      unsave.mutate({ modelId });
    },
    restore: (model, index) => {
      if (!account.loggedIn) {
        setLocal((current) =>
          current.some((m) => m.id === model.id)
            ? current
            : [...current.slice(0, index), model, ...current.slice(index)],
        );
        return;
      }
      changeSaved((current) =>
        current.some((m) => m.id === model.id)
          ? current
          : [
              ...current.slice(0, index),
              toSynced(model),
              ...current.slice(index),
            ],
      );
      save.mutate({
        ...toCustomerModel(model),
        savedAt: model.savedAt,
        photoKey: model.photoKey,
      });
    },
    rename: (modelId, name) => {
      const next = name.trim().slice(0, MAX_NAME).trim();
      if (!next) return;
      if (!account.loggedIn) {
        setLocal((current) =>
          current.map((m) => (m.id === modelId ? { ...m, name: next } : m)),
        );
        return;
      }
      changeSaved((current) =>
        current.map((m) => (m.id === modelId ? { ...m, name: next } : m)),
      );
      rename.mutate({ modelId, name: next });
    },
    setImage: (modelId, image) => {
      if (!account.loggedIn) {
        setLocal((current) =>
          current.map((m) => (m.id === modelId ? { ...m, image } : m)),
        );
        return;
      }
      changeSaved((current) =>
        current.map((m) => (m.id === modelId ? { ...m, image } : m)),
      );
      setPhoto.mutate({ modelId, photo: image });
    },
    clear: () => {
      setLocal(() => []);
      if (!account.loggedIn) return;
      for (const m of synced ?? []) unsave.mutate({ modelId: m.id });
      changeSaved(() => []);
    },
    has: (modelId) => saved.some((m) => m.id === modelId),
    get: (modelId) =>
      saved.find((m) => m.id === modelId) ??
      models.find((m) => m.id === modelId),
  };

  return <SavedContext value={store}>{children}</SavedContext>;
}

export function useSaved() {
  const store = use(SavedContext);
  if (!store) throw new Error("useSaved must be used inside SavedProvider");
  return store;
}

// The pickup postal code, asked for the first time the customer chooses makers.

type Profile = { postalCode: string; area: string };

type ProfileStore = {
  /** Unset until the customer gives a postal code. */
  profile?: Profile;
  /** False until we know whether there is a postal code. */
  isLoaded: boolean;
  /** Set when that couldn't be loaded: there may be a saved one. */
  isError: boolean;
  isFetching: boolean;
  refetch: () => void;
  setPostalCode: (postalCode: string, area: string) => void;
  /** Forgets the postal code kept on this phone before account sync. */
  clear: () => void;
};

const ProfileContext = createContext<ProfileStore | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const trpc = useTRPC();
  const account = useAccountItems();
  // Kept on this phone, encrypted in the Keychain/Keystore, before account
  // sync; merged into the account at the next login.
  const [local, setLocal, isLocalLoaded] = usePersisted<Profile | null>(
    "profile",
    null,
    SecureStore,
  );
  const setPostalCode = useMutation(
    trpc.customer.setPostalCode.mutationOptions(account.saveOptions),
  );
  const { mutateAsync: mergeAsync } = useMutation(
    trpc.customer.merge.mutationOptions(account.mergeOptions),
  );
  const { userId } = account;
  const mergedFor = useRef<string>(undefined);

  useEffect(() => {
    // Forgotten at logout, so the next login merges again.
    if (!userId) mergedFor.current = undefined;
    if (!userId || !local || mergedFor.current === userId) return;
    mergedFor.current = userId;
    mergeAsync({ saved: [], cart: [], postalCode: local.postalCode })
      .then((result) => {
        if (result.ok) setLocal(() => null);
      })
      .catch(() => {});
  }, [userId, local, mergeAsync, setLocal]);

  const pickup = account.items?.pickup;
  // The copy of the items kept on this phone leaves the postal code out, so
  // until they are fetched again there is an area without one.
  const isCodeKnown = !!account.items && (!pickup || !!pickup.postalCode);

  const store: ProfileStore = {
    profile: account.loggedIn
      ? ((isCodeKnown ? pickup : undefined) ?? local ?? undefined)
      : (local ?? undefined),
    isLoaded: account.loggedIn ? isCodeKnown : isLocalLoaded,
    isError: account.isFetchError && !isCodeKnown,
    isFetching: account.isFetching,
    refetch: account.refetch,
    setPostalCode: (postalCode, area) => {
      if (!account.loggedIn) {
        setLocal(() => ({ postalCode, area }));
        return;
      }
      account.update((items) => ({ ...items, pickup: { postalCode, area } }));
      setPostalCode.mutate({ postalCode });
    },
    clear: () => setLocal(() => null),
  };

  return <ProfileContext value={store}>{children}</ProfileContext>;
}

export function useProfile() {
  const store = use(ProfileContext);
  if (!store) throw new Error("useProfile must be used inside ProfileProvider");
  return store;
}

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
  const upsertLine = useMutation(
    trpc.customer.upsertLine.mutationOptions({
      ...account.saveOptions,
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
    trpc.customer.setQuantity.mutationOptions(account.saveOptions),
  );
  const setLineFile = useMutation(
    trpc.customer.setLineFile.mutationOptions(account.saveOptions),
  );
  const removeLine = useMutation(
    trpc.customer.removeLine.mutationOptions(account.saveOptions),
  );
  const clearCart = useMutation(
    trpc.customer.clearCart.mutationOptions(account.saveOptions),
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
  // Until the merge finishes, lines from this phone still show.
  const lines = [
    ...synced,
    ...local.filter((p) => !synced.some((l) => l.modelId === p.modelId)),
  ];

  // A line the merge at login left on this phone. The account doesn't have it,
  // so changing it saves the whole line.
  const leftover = (modelId: string) =>
    account.items && !synced.some((l) => l.modelId === modelId)
      ? local.find((l) => l.modelId === modelId)
      : undefined;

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

const MODEL_FILE = /\.(stl|3mf|obj)$/i;

type PickedModelFile = { name: string; uri: string; sizeBytes: number };

/** Picks a model file from Files. Undefined when cancelled. */
export async function pickModelFile(): Promise<
  PickedModelFile | { error: string } | undefined
> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    copyToCacheDirectory: true,
  });
  const picked = result.canceled ? undefined : result.assets[0];
  if (!picked) return undefined;
  if (!MODEL_FILE.test(picked.name))
    return { error: "Choose an STL, 3MF or OBJ file." };
  return {
    name: picked.name,
    uri: picked.uri,
    sizeBytes: picked.size ?? new File(picked.uri).size,
  };
}

/**
 * Uploads a picked model file straight to storage. Resolves to the uploaded
 * file or a message to show.
 */
export function useModelFileUpload() {
  const trpc = useTRPC();
  const { mutateAsync: prepare } = useMutation(
    trpc.customer.prepareUpload.mutationOptions(),
  );
  const { mutateAsync: logFailure } = useMutation(
    trpc.customer.logUploadFailure.mutationOptions(),
  );
  return async (
    picked: PickedModelFile,
  ): Promise<{ file: UploadedFile } | { error: string }> => {
    try {
      const prepared = await prepare({
        name: picked.name,
        sizeBytes: picked.sizeBytes,
      });
      if (!prepared.ok) return { error: prepared.error };
      const response = await fetch(prepared.data.url, {
        method: "PUT",
        body: new File(picked.uri),
        headers: prepared.data.headers,
      });
      if (!response.ok) {
        // Storage explains a refusal in XML, e.g. <Code>SignatureDoesNotMatch</Code>
        const body = await response.text().catch(() => "");
        void logFailure({
          status: response.status,
          code: /<Code>([^<]{1,100})<\/Code>/.exec(body)?.[1],
          sizeBytes: picked.sizeBytes,
        }).catch(() => {});
        throw new Error(`Upload failed: ${response.status}`);
      }
      return {
        file: {
          key: prepared.data.key,
          name: picked.name,
          sizeBytes: picked.sizeBytes,
        },
      };
    } catch {
      return {
        error: "Your file didn't upload. Check your connection and try again.",
      };
    }
  };
}

export function useCart() {
  const store = use(CartContext);
  if (!store) throw new Error("useCart must be used inside CartProvider");
  return store;
}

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
