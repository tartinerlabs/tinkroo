import { type Href, router } from "expo-router";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

/**
 * Shopping or Maker: one account, two modes, like Airbnb's "Switch to
 * hosting". Each mode has its own tabs. The app opens in the last one used.
 */
export type Mode = "shopping" | "maker";

const KEY = "mode";

const read = (): Mode => {
  try {
    return Storage.getItemSync(KEY) === "maker" ? "maker" : "shopping";
  } catch {
    return "shopping";
  }
};

let current = read();
const listeners = new Set<() => void>();

export function setMode(next: Mode) {
  if (next === current) return;
  current = next;
  try {
    Storage.setItemSync(KEY, next);
  } catch {}
  for (const listener of listeners) listener();
}

export function getMode() {
  return current;
}

export function useMode() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

/** The first tab of each mode. */
export const MODE_HOME = {
  shopping: "/home",
  maker: "/requests",
} as const satisfies Record<Mode, Href>;

/** Switches mode and opens its first tab, closing any sheet on top. */
export function switchMode(next: Mode) {
  setMode(next);
  router.dismissTo(MODE_HOME[next]);
}
