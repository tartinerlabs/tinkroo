import {
  fromCustomerModel,
  toCustomerModel,
  useAccountItems,
} from "@mobile/data/account-items";
import { models } from "@mobile/data/mock";
import type { SavedModel } from "@mobile/data/types";
import { photoFromFile } from "@mobile/lib/photo";
import { useTRPC } from "@mobile/lib/trpc";
import { usePersisted } from "@mobile/lib/use-persisted";
import { useMutation } from "@tanstack/react-query";
import type { CustomerSavedModel } from "@web/lib/data/types";
import { createContext, type ReactNode, use, useEffect, useRef } from "react";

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
