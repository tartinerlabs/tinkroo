import Storage from "expo-sqlite/kv-store";
import { useEffect, useState } from "react";

/**
 * Loads a JSON value kept on this phone and saves every change back.
 * `isLoaded` stays false until the first read finishes, so screens can wait
 * instead of flashing the empty state.
 */
export function usePersisted<T>(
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
