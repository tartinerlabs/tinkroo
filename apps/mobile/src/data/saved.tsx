import {
  fromCustomerModel,
  toCustomerModel,
  useAccountItems,
} from "@mobile/data/account-items";
import { models } from "@mobile/data/mock";
import type { SavedModel } from "@mobile/data/types";
import { photoFromFile } from "@mobile/lib/photo";
import { useTRPC, useTRPCClient } from "@mobile/lib/trpc";
import { usePersisted } from "@mobile/lib/use-persisted";
import {
  type MutationState,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { CustomerSavedModel } from "@web/lib/data/types";
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useEffectEvent,
  useRef,
} from "react";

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

const MOVE_KEY = ["saved", "move"];
type SaveResult = { ok: true } | { ok: false; error: string };
type MoveState = MutationState<SaveResult, unknown, SavedModel[]>;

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
  const trpcClient = useTRPCClient();
  const queryClient = useQueryClient();
  const account = useAccountItems();
  // Saved while logged out. A new key: the old "saved-models" held ids of
  // mock models only.
  const [local, setLocal, isLocalLoaded] = usePersisted<SavedModel[]>(
    "saved-models-v2",
    [],
  );
  // One scope sends the changes one after another, in the order they were
  // made. Logging out empties it, so none reaches the next login's account.
  const saveOptions = { ...account.saveOptions, scope: { id: "saved" } };
  const save = useMutation(trpc.customer.save.mutationOptions(saveOptions));
  const unsave = useMutation(trpc.customer.unsave.mutationOptions(saveOptions));

  /** The last move of a model into the account: waiting, running or ended. */
  const lastMove = (modelId: string) =>
    queryClient
      .getMutationCache()
      .findAll({ mutationKey: MOVE_KEY })
      .map(({ state }) => state as MoveState)
      .findLast(({ variables }) => variables?.some((m) => m.id === modelId));
  // A model that couldn't move is still on this phone, with its changes, so
  // the account not having it is no news.
  const isMoveFailed = (modelId: string) => {
    const move = lastMove(modelId);
    return move?.status === "error" || move?.data?.ok === false;
  };
  const changeOptions = {
    ...saveOptions,
    onSuccess: (result: SaveResult, { modelId }: { modelId: string }) => {
      if (!isMoveFailed(modelId)) saveOptions.onSuccess(result);
    },
    onError: (_error: unknown, { modelId }: { modelId: string }) => {
      if (!isMoveFailed(modelId)) saveOptions.onError();
    },
  };
  const rename = useMutation(
    trpc.customer.rename.mutationOptions(changeOptions),
  );
  const setPhoto = useMutation(
    trpc.customer.setPhoto.mutationOptions(changeOptions),
  );
  /**
   * Moves models from this phone into the account, with their photos. They
   * stay on this phone if it fails, to try again at the next login or launch.
   */
  const { mutate: moveToAccount } = useMutation({
    ...account.mergeOptions,
    scope: saveOptions.scope,
    mutationKey: MOVE_KEY,
    // Reads the photos here, so the move keeps its place among the changes
    mutationFn: async (moved: SavedModel[]) => {
      const withPhotos = await Promise.all(
        moved.map(async (m) => ({
          ...toCustomerModel(m),
          photo: await localPhoto(m.image),
          savedAt: m.savedAt,
        })),
      );
      return trpcClient.customer.merge.mutate({ saved: withPhotos, cart: [] });
    },
    onSuccess: (result, moved) => {
      if (!result.ok) return;
      // Removed and put back meanwhile: a later move still needs that copy
      const done = moved.filter(({ id }) => {
        const last = lastMove(id);
        return !last || last.variables === moved;
      });
      setLocal((current) =>
        current.filter((m) => !done.some((d) => d.id === m.id)),
      );
    },
  });
  const { userId } = account;
  // Tried once per login, so a failed merge doesn't repeat on every render.
  const mergedFor = useRef<string>(undefined);

  const moveAtLogin = useEffectEvent(() => {
    if (local.length > 0) moveToAccount(local);
  });

  // At login, what was saved on this phone moves into the account. Undo also
  // keeps a model here while logged in, and sends it itself.
  useEffect(() => {
    // Forgotten at logout, so the next login merges again.
    if (!userId) mergedFor.current = undefined;
    if (!userId || !isLocalLoaded || mergedFor.current === userId) return;
    mergedFor.current = userId;
    moveAtLogin();
  }, [userId, isLocalLoaded]);

  const synced = account.items?.saved.map(fromCustomerModel);
  // Until the merge finishes, models saved on this phone still show.
  const onlyLocal = local.filter((m) => !synced?.some((s) => s.id === m.id));
  const saved = account.loggedIn ? [...onlyLocal, ...(synced ?? [])] : local;

  const changeSaved = (
    change: (saved: CustomerSavedModel[]) => CustomerSavedModel[],
  ) => account.update((items) => ({ ...items, saved: change(items.saved) }));

  const toSynced = (model: SavedModel): CustomerSavedModel => ({
    ...toCustomerModel(model),
    image: model.image,
    photoKey: model.photoKey,
    savedAt: model.savedAt ?? new Date().toISOString(),
  });

  /** Changes a model where it is kept. `send` makes the change in the account. */
  const change = (
    modelId: string,
    changes: Pick<SavedModel, "name"> | Pick<SavedModel, "image">,
    send: () => void,
  ) => {
    setLocal((current) =>
      current.map((m) => (m.id === modelId ? { ...m, ...changes } : m)),
    );
    if (!account.loggedIn) return;
    // Left on this phone by a failed merge: the account doesn't have it, so
    // the whole model moves there first.
    const leftover = onlyLocal.find((m) => m.id === modelId);
    if (leftover && lastMove(modelId)?.status !== "pending") {
      const changed = { ...leftover, ...changes };
      changeSaved((current) => [
        toSynced(changed),
        ...current.filter((m) => m.id !== modelId),
      ]);
      moveToAccount([changed]);
      // Sent too, in case the account got the model as it was in the meantime.
      send();
      return;
    }
    changeSaved((current) =>
      current.map((m) => (m.id === modelId ? { ...m, ...changes } : m)),
    );
    send();
  };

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
      setLocal((current) => current.filter((m) => m.id !== modelId));
      if (!account.loggedIn) return;
      changeSaved((current) => current.filter((m) => m.id !== modelId));
      unsave.mutate({ modelId });
    },
    restore: (model, index) => {
      // A photo the account has never had goes there with the whole model.
      const isKeptHere = !account.loggedIn || !model.photoKey;
      if (isKeptHere)
        setLocal((current) =>
          current.some((m) => m.id === model.id)
            ? current
            : [...current.slice(0, index), model, ...current.slice(index)],
        );
      if (!account.loggedIn) return;
      changeSaved((current) =>
        current.some((m) => m.id === model.id)
          ? current
          : [
              ...current.slice(0, index),
              toSynced(model),
              ...current.slice(index),
            ],
      );
      if (isKeptHere) {
        moveToAccount([model]);
        return;
      }
      save.mutate({
        ...toCustomerModel(model),
        savedAt: model.savedAt,
        photoKey: model.photoKey,
      });
    },
    rename: (modelId, name) => {
      const next = name.trim().slice(0, MAX_NAME).trim();
      if (!next) return;
      change(modelId, { name: next }, () =>
        rename.mutate({ modelId, name: next }),
      );
    },
    setImage: (modelId, image) =>
      change(modelId, { image }, () =>
        setPhoto.mutate({ modelId, photo: image }),
      ),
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
