"use client";

import { toast } from "@heroui/react";
import { isRedirect } from "@web/components/is-redirect";
import {
  clearCartAction,
  logModelUploadFailureAction,
  mergeCustomerItemsAction,
  prepareModelUploadAction,
  removeCartLineAction,
  renameSavedModelAction,
  saveModelAction,
  setCartLineFileAction,
  setCartQuantityAction,
  setPickupPostalCodeAction,
  unsaveModelAction,
  upsertCartLineAction,
} from "@web/lib/actions";
import type { OrderingSettings } from "@web/lib/data/settings/ordering";
import type {
  ActionResult,
  CustomerItems,
  CustomerModel,
  LineMeasure,
  MaterialId,
  NewRequestLine,
  SavedModel,
  UploadedFile,
} from "@web/lib/data/types";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { withIdea } from "./ideas";

export type CartLine = {
  modelId: string;
  /** The model as it was when added, so the line survives it leaving Saved. */
  model: SavedModel;
  material: MaterialId;
  colourId: string;
  qty: number;
  note?: string;
  /** Unset until the model file is added. Needed to send the order. */
  file?: UploadedFile;
  /** How Tinkroo measured the file, for price estimates. From the account only. */
  measure?: LineMeasure;
};

export type Pickup = { postalCode: string; area: string };

/** The material and colour a new cart line starts with, from Settings. */
type Usual = Pick<OrderingSettings, "usualMaterial" | "usualColourId">;

/** Longest model name, as in the app. */
export const MAX_NAME = 80;
export const MAX_QTY = 20;

/** Only what the account keeps of a model. */
const toCustomerModel = (m: SavedModel): CustomerModel => ({
  id: m.id,
  name: m.name,
  source: m.source,
  url: m.url,
  hex: m.hex,
  sizeMm: m.sizeMm,
  fileCount: m.fileCount,
});

const toCustomerLine = (line: CartLine) => ({
  model: toCustomerModel(line.model),
  material: line.material,
  colourId: line.colourId,
  quantity: line.qty,
  note: line.note,
  file: line.file,
});

/**
 * Where this browser keeps Saved, the cart and the pickup postal code while
 * logged out, until login moves them into the account.
 */
const LOCAL_KEYS = {
  saved: "tinkroo:saved",
  cart: "tinkroo:cart",
  pickup: "tinkroo:pickup",
};

function readLocal<T>(key: string): T | undefined {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Moves what this browser kept while logged out into the account, the same
 * merge the app makes at login. The keys are removed only after it succeeds.
 */
async function mergeLocalItems() {
  const saved = readLocal<SavedModel[]>(LOCAL_KEYS.saved) ?? [];
  const cart = readLocal<CartLine[]>(LOCAL_KEYS.cart) ?? [];
  const pickup = readLocal<Pickup | null>(LOCAL_KEYS.pickup);
  if (saved.length === 0 && cart.length === 0 && !pickup) return true;
  const result = await mergeCustomerItemsAction({
    saved: saved.map(toCustomerModel),
    cart: cart.map(toCustomerLine),
    postalCode: pickup?.postalCode,
  });
  if (result.ok)
    for (const key of Object.values(LOCAL_KEYS)) localStorage.removeItem(key);
  return result.ok;
}

let failedToast: string | undefined;

/** Says so when a save fails. A new failure replaces the last one's toast. */
function reportFailure(result: Promise<ActionResult<unknown>>) {
  const show = (message: string) => {
    if (failedToast) toast.close(failedToast);
    failedToast = toast.danger(message);
  };
  result.then(
    (r) => {
      if (!r.ok) show(r.error);
    },
    (error) => {
      if (!isRedirect(error))
        show("Couldn't save that change. Check your connection and try again.");
    },
  );
}

type CustomerStore = {
  isLoaded: boolean;
  /** Logged out, everything here stays in this browser. */
  loggedIn: boolean;
  /** Newest first. */
  saved: SavedModel[];
  /** Adds a model to Saved. Returns false when it was already there. */
  save: (model: SavedModel) => boolean;
  unsave: (modelId: string) => void;
  /** Puts a removed model back where it was (Undo). */
  restore: (model: SavedModel, index: number) => void;
  rename: (modelId: string, name: string) => void;
  cart: CartLine[];
  /** Adds a line, or replaces the line for the same model. */
  upsertLine: (line: CartLine) => void;
  setQty: (modelId: string, qty: number) => void;
  setLineFile: (modelId: string, file: UploadedFile) => void;
  removeLine: (modelId: string) => void;
  clearCart: () => void;
  /** Unset until the customer gives a postal code. */
  pickup?: Pickup;
  setPickup: (pickup: Pickup) => void;
  /** Unset when logged out. */
  usual?: Usual;
};

const CustomerContext = createContext<CustomerStore | null>(null);

/**
 * Saved, the cart and the pickup postal code, kept in the account so the app
 * and the web show the same. Changes show at once and are saved in the
 * background; every save refreshes the page, which brings the account's copy
 * back, so a failed save is undone. Coming back to the tab refreshes too, to
 * pick up changes made in the app. Logged out (items resolve to null), they
 * stay in this browser and move into the account at login.
 */
export function CustomerStoreProvider({
  items,
  usual: usualChoices,
  children,
}: {
  items: Promise<CustomerItems | null>;
  usual: Promise<Usual | null>;
  children: ReactNode;
}) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [saved, setSaved] = useState<SavedModel[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pickup, setPickupState] = useState<Pickup>();
  const [usual, setUsual] = useState<Usual>();
  // The browser's cart, shown until the merge at login has moved it.
  const [localCart, setLocalCart] = useState<CartLine[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([items, usualChoices]).then(([next, nextUsual]) => {
      if (!active) return;
      setUsual(nextUsual ?? undefined);
      if (!next) {
        // Also when the login has run out, so new items stay in this browser.
        setLoggedIn(false);
        setLocalCart([]);
        setSaved(readLocal<SavedModel[]>(LOCAL_KEYS.saved) ?? []);
        setCart(readLocal<CartLine[]>(LOCAL_KEYS.cart) ?? []);
        setPickupState(readLocal<Pickup>(LOCAL_KEYS.pickup));
        setIsLoaded(true);
        return;
      }
      setLoggedIn(true);
      // Read with the account's copy, so the cart is whole once loaded.
      setLocalCart(readLocal<CartLine[]>(LOCAL_KEYS.cart) ?? []);
      setSaved(next.saved.map(withIdea));
      setCart(
        next.cart.map(({ quantity, ...line }) => ({
          ...line,
          model: withIdea(line.model),
          modelId: line.model.id,
          qty: quantity,
        })),
      );
      setPickupState(next.pickup);
      setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [items, usualChoices]);

  // At login, what this browser kept moves into the account.
  useEffect(() => {
    if (!loggedIn) return;
    mergeLocalItems()
      // Kept on a failure, to try again at the next visit.
      .then((ok) => ok && setLocalCart([]))
      .catch(() => {});
  }, [loggedIn]);

  // Logged out, every change is kept in this browser.
  useEffect(() => {
    if (!isLoaded || loggedIn) return;
    localStorage.setItem(LOCAL_KEYS.saved, JSON.stringify(saved));
    localStorage.setItem(LOCAL_KEYS.cart, JSON.stringify(cart));
    if (pickup) localStorage.setItem(LOCAL_KEYS.pickup, JSON.stringify(pickup));
  }, [isLoaded, loggedIn, saved, cart, pickup]);

  /**
   * Until the merge at login has worked, a line can still be in this browser.
   * Changes go to that copy too, so it shows them and the next merge keeps them.
   */
  const changeLocalCart = (change: (lines: CartLine[]) => CartLine[]) => {
    const lines = readLocal<CartLine[]>(LOCAL_KEYS.cart);
    if (!loggedIn || !lines) return;
    const next = change(lines);
    localStorage.setItem(LOCAL_KEYS.cart, JSON.stringify(next));
    setLocalCart(next);
  };

  const store: CustomerStore = {
    isLoaded,
    loggedIn,
    saved,
    save: (model) => {
      if (saved.some((m) => m.id === model.id)) return false;
      setSaved((current) =>
        current.some((m) => m.id === model.id) ? current : [model, ...current],
      );
      if (loggedIn) reportFailure(saveModelAction(toCustomerModel(model)));
      return true;
    },
    unsave: (modelId) => {
      setSaved((current) => current.filter((m) => m.id !== modelId));
      if (loggedIn) reportFailure(unsaveModelAction(modelId));
    },
    restore: (model, index) => {
      setSaved((current) =>
        current.some((m) => m.id === model.id)
          ? current
          : [...current.slice(0, index), model, ...current.slice(index)],
      );
      if (loggedIn)
        reportFailure(
          saveModelAction({
            ...toCustomerModel(model),
            savedAt: model.savedAt,
            photoKey: model.photoKey,
          }),
        );
    },
    rename: (modelId, name) => {
      const next = name.trim().slice(0, MAX_NAME).trim();
      if (!next) return;
      setSaved((current) =>
        current.map((m) => (m.id === modelId ? { ...m, name: next } : m)),
      );
      if (loggedIn) reportFailure(renameSavedModelAction(modelId, next));
    },
    // Until the merge finishes, lines from this browser still show.
    cart: [
      ...cart,
      ...localCart.filter((p) => !cart.some((l) => l.modelId === p.modelId)),
    ],
    upsertLine: (line) => {
      setCart((current) =>
        current.some((l) => l.modelId === line.modelId)
          ? current.map((l) => (l.modelId === line.modelId ? line : l))
          : [...current, line],
      );
      changeLocalCart((lines) =>
        lines.map((l) => (l.modelId === line.modelId ? line : l)),
      );
      if (loggedIn) reportFailure(upsertCartLineAction(toCustomerLine(line)));
    },
    setQty: (modelId, qty) => {
      const next = Math.max(1, Math.min(MAX_QTY, qty));
      const change = (lines: CartLine[]) =>
        lines.map((l) => (l.modelId === modelId ? { ...l, qty: next } : l));
      setCart(change);
      changeLocalCart(change);
      if (loggedIn) reportFailure(setCartQuantityAction(modelId, next));
    },
    setLineFile: (modelId, file) => {
      // The account may not have this line yet, and the merge leaves files out
      const local = readLocal<CartLine[]>(LOCAL_KEYS.cart)?.find(
        (l) => l.modelId === modelId,
      );
      if (local) {
        store.upsertLine({ ...local, file });
        return;
      }
      setCart((current) =>
        current.map((l) => (l.modelId === modelId ? { ...l, file } : l)),
      );
      reportFailure(setCartLineFileAction(modelId, file));
    },
    removeLine: (modelId) => {
      const change = (lines: CartLine[]) =>
        lines.filter((l) => l.modelId !== modelId);
      setCart(change);
      changeLocalCart(change);
      if (loggedIn) reportFailure(removeCartLineAction(modelId));
    },
    clearCart: () => {
      setCart([]);
      changeLocalCart(() => []);
      if (loggedIn) reportFailure(clearCartAction());
    },
    pickup,
    setPickup: (next) => {
      setPickupState(next);
      if (loggedIn) reportFailure(setPickupPostalCodeAction(next.postalCode));
    },
    usual,
  };

  return <CustomerContext value={store}>{children}</CustomerContext>;
}

export function useCustomerStore() {
  const store = use(CustomerContext);
  if (!store)
    throw new Error(
      "useCustomerStore must be used inside CustomerStoreProvider",
    );
  return store;
}

/** The cart as the API takes it: size and estimates only when known. */
export const toRequestLines = (lines: CartLine[]): NewRequestLine[] =>
  lines.map(({ model, ...line }) => ({
    name: model.name,
    material: line.material,
    colourId: line.colourId,
    quantity: line.qty,
    sizeMm: model.sizeMm,
    gramsEach: model.gramsEach,
    minutesEach: model.minutesEach,
    file: line.file,
    sourceUrl: model.url,
    note: line.note,
  }));

/** Model files customers can upload, for the file picker. */
export const MODEL_FILE_TYPES = ".stl,.3mf,.obj";

/**
 * Uploads a model file straight to storage. Returns the uploaded file, or a
 * message to show.
 */
export async function uploadModelFile(
  file: File,
): Promise<{ file: UploadedFile } | { error: string }> {
  const prepared = await prepareModelUploadAction({
    name: file.name,
    sizeBytes: file.size,
  });
  if (!prepared.ok) return { error: prepared.error };
  const response = await fetch(prepared.data.url, {
    method: "PUT",
    body: file,
    headers: prepared.data.headers,
  }).catch(() => null);
  if (!response?.ok) {
    // Storage explains a refusal in XML, e.g. <Code>SignatureDoesNotMatch</Code>
    const body = (await response?.text().catch(() => "")) ?? "";
    void logModelUploadFailureAction({
      status: response?.status ?? 0,
      code: /<Code>([^<]{1,100})<\/Code>/.exec(body)?.[1],
      sizeBytes: file.size,
    }).catch(() => {});
    return {
      error: "Your file didn't upload. Check your connection and try again.",
    };
  }
  return {
    file: { key: prepared.data.key, name: file.name, sizeBytes: file.size },
  };
}

/** The cart's count in the navigation. Nothing when empty. */
export function CartCount() {
  const { cart } = useCustomerStore();
  return cart.length > 0 ? cart.length : null;
}
