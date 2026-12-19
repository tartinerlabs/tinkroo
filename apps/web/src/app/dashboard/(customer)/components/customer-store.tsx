"use client";

import {
  clearCartAction,
  mergeCustomerItemsAction,
  removeCartLineAction,
  renameSavedModelAction,
  saveModelAction,
  setCartQuantityAction,
  setPickupPostalCodeAction,
  unsaveModelAction,
  upsertCartLineAction,
} from "@web/lib/actions";
import type {
  CustomerItems,
  CustomerModel,
  MaterialId,
  NewRequestLine,
} from "@web/lib/data/types";
import { createContext, type ReactNode, use, useEffect, useState } from "react";

/**
 * A model in Saved. Models saved from a link have only a name, the site and
 * the link: nothing is fetched from the model sites, so size and estimates are
 * unknown and the Maker checks them from the link.
 */
export type SavedModel = {
  id: string;
  name: string;
  /** Where it came from, e.g. "Printables" or "label-holder.3mf". */
  source: string;
  /** Link to the model page, for models saved from a link. */
  url?: string;
  /** Tile colour when there is no photo (data, not a theme colour). */
  hex: string;
  image?: string;
  /** Known only for some models. */
  sizeMm?: [number, number, number];
  gramsEach?: number;
  minutesEach?: number;
  fileCount?: number;
  /** When and with which photo it was saved, so Undo puts it back as it was. */
  savedAt?: string;
  photoKey?: string;
};

export type CartLine = {
  modelId: string;
  /** The model as it was when added, so the line survives it leaving Saved. */
  model: SavedModel;
  material: MaterialId;
  colourId: string;
  qty: number;
  note?: string;
};

export type Pickup = { postalCode: string; area: string };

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
});

/** Keys this browser used before Saved and the cart moved to the account. */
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
 * Moves what this browser kept before account sync into the account, once.
 * The keys are removed only after the merge succeeds.
 */
async function mergeLocalItems() {
  const saved = readLocal<SavedModel[]>(LOCAL_KEYS.saved) ?? [];
  const cart = readLocal<CartLine[]>(LOCAL_KEYS.cart) ?? [];
  const pickup = readLocal<Pickup | null>(LOCAL_KEYS.pickup);
  if (saved.length === 0 && cart.length === 0 && !pickup) return;
  const result = await mergeCustomerItemsAction({
    saved: saved.map(toCustomerModel),
    cart: cart.map(toCustomerLine),
    postalCode: pickup?.postalCode,
  });
  if (result.ok)
    for (const key of Object.values(LOCAL_KEYS)) localStorage.removeItem(key);
}

type CustomerStore = {
  isLoaded: boolean;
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
  removeLine: (modelId: string) => void;
  clearCart: () => void;
  /** Unset until the customer gives a postal code. */
  pickup?: Pickup;
  setPickup: (pickup: Pickup) => void;
};

const CustomerContext = createContext<CustomerStore | null>(null);

/**
 * Saved, the cart and the pickup postal code, kept in the account so the app
 * and the web show the same. Changes show at once and are saved in the
 * background; every save refreshes the page, which brings the account's copy
 * back, so a failed save is undone. Coming back to the tab refreshes too, to
 * pick up changes made in the app.
 */
export function CustomerStoreProvider({
  items,
  children,
}: {
  items: Promise<CustomerItems>;
  children: ReactNode;
}) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [saved, setSaved] = useState<SavedModel[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [pickup, setPickupState] = useState<Pickup>();

  useEffect(() => {
    let active = true;
    items.then((next) => {
      if (!active) return;
      setSaved(next.saved);
      setCart(
        next.cart.map(({ quantity, ...line }) => ({
          ...line,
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
  }, [items]);

  useEffect(() => {
    mergeLocalItems().catch(() => {});
  }, []);

  const store: CustomerStore = {
    isLoaded,
    saved,
    save: (model) => {
      if (saved.some((m) => m.id === model.id)) return false;
      setSaved((current) =>
        current.some((m) => m.id === model.id) ? current : [model, ...current],
      );
      saveModelAction(toCustomerModel(model));
      return true;
    },
    unsave: (modelId) => {
      setSaved((current) => current.filter((m) => m.id !== modelId));
      unsaveModelAction(modelId);
    },
    restore: (model, index) => {
      setSaved((current) =>
        current.some((m) => m.id === model.id)
          ? current
          : [...current.slice(0, index), model, ...current.slice(index)],
      );
      saveModelAction({
        ...toCustomerModel(model),
        savedAt: model.savedAt,
        photoKey: model.photoKey,
      });
    },
    rename: (modelId, name) => {
      const next = name.trim().slice(0, MAX_NAME).trim();
      if (!next) return;
      setSaved((current) =>
        current.map((m) => (m.id === modelId ? { ...m, name: next } : m)),
      );
      renameSavedModelAction(modelId, next);
    },
    cart,
    upsertLine: (line) => {
      setCart((current) =>
        current.some((l) => l.modelId === line.modelId)
          ? current.map((l) => (l.modelId === line.modelId ? line : l))
          : [...current, line],
      );
      upsertCartLineAction(toCustomerLine(line));
    },
    setQty: (modelId, qty) => {
      const next = Math.max(1, Math.min(MAX_QTY, qty));
      setCart((current) =>
        current.map((l) => (l.modelId === modelId ? { ...l, qty: next } : l)),
      );
      setCartQuantityAction(modelId, next);
    },
    removeLine: (modelId) => {
      setCart((current) => current.filter((l) => l.modelId !== modelId));
      removeCartLineAction(modelId);
    },
    clearCart: () => {
      setCart([]);
      clearCartAction();
    },
    pickup,
    setPickup: (next) => {
      setPickupState(next);
      setPickupPostalCodeAction(next.postalCode);
    },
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
    fileCount: model.fileCount ?? 0,
    sourceUrl: model.url,
    note: line.note,
  }));

/** The cart's count in the navigation. Nothing when empty. */
export function CartCount() {
  const { cart } = useCustomerStore();
  return cart.length > 0 ? cart.length : null;
}
