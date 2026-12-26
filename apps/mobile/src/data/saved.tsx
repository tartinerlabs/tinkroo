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
  // One scope sends the changes one after another, so an older name or photo
  // can't reach the account last.
  const scope = { id: "saved" };
  const saveOptions = { ...account.saveOptions, scope };
  const save = useMutation(trpc.customer.save.mutationOptions(saveOptions));
  const unsave = useMutation(trpc.customer.unsave.mutationOptions(saveOptions));
  const rename = useMutation(trpc.customer.rename.mutationOptions(saveOptions));
  const setPhoto = useMutation(
    trpc.customer.setPhoto.mutationOptions(saveOptions),
  );
  const { mutateAsync: mergeAsync } = useMutation(
    trpc.customer.merge.mutationOptions({ ...account.mergeOptions, scope }),
  );
  const { userId } = account;
  // Tried once per login, so a failed merge doesn't repeat on every render.
  const mergedFor = useRef<string>(undefined);

  /** Models on their way into the account, each with its latest move. */
  const moving = useRef(new Map<string, Promise<boolean>>());

  const sendModels = async (moved: SavedModel[]) => {
    try {
      const saved = await Promise.all(
        moved.map(async (m) => ({
          ...toCustomerModel(m),
          photo: await localPhoto(m.image),
          savedAt: m.savedAt,
        })),
      );
      const result = await mergeAsync({ saved, cart: [] });
      if (result.ok)
        setLocal((current) =>
          current.filter((m) => !moved.some((s) => s.id === m.id)),
        );
      return result.ok;
    } catch {
      return false;
    }
  };
  /**
   * Moves models from this phone into the account, with their photos. They
   * stay on this phone if it fails, to try again at the next login or launch.
   */
  const moveToAccount = (moved: SavedModel[]) => {
    const move = sendModels(moved);
    for (const { id } of moved) moving.current.set(id, move);
    move.then(() => {
      for (const { id } of moved)
        if (moving.current.get(id) === move) moving.current.delete(id);
    });
    return move;
  };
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
    // On its way into the account: this change goes after it, and stays on
    // this phone if the model does.
    const move = moving.current.get(modelId);
    if (move) {
      changeSaved((current) =>
        current.map((m) => (m.id === modelId ? { ...m, ...changes } : m)),
      );
      move.then((moved) => moved && send());
      return;
    }
    // Left on this phone by a failed merge: the account doesn't have it, so
    // the whole model moves there first.
    const leftover = onlyLocal.find((m) => m.id === modelId);
    if (leftover) {
      const changed = { ...leftover, ...changes };
      changeSaved((current) => [
        toSynced(changed),
        ...current.filter((m) => m.id !== modelId),
      ]);
      // Sent too, in case the account got the model as it was in the meantime.
      moveToAccount([changed]).then((moved) => moved && send());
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
      const send = () => unsave.mutate({ modelId });
      // Else a move still on its way would bring it back.
      const move = moving.current.get(modelId);
      if (move) move.then(send);
      else send();
    },
    restore: (model, index) => {
      // A photo the account has never had goes there with the whole model.
      const isOnPhone = !account.loggedIn || !model.photoKey;
      if (isOnPhone)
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
      if (isOnPhone) {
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
