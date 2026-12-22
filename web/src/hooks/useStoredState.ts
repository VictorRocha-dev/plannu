import { useCallback, useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "@/lib/storage";

const EVENT = "yf-stored-state";

/** A JSON preference in localStorage, shared by every component that reads the same key. */
export function useStoredState<T>(key: string, fallback: T): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(EVENT, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(EVENT, onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    () => readStorage(key),
    () => null,
  );
  let value = fallback;
  if (raw !== null) {
    try {
      value = JSON.parse(raw) as T;
    } catch {
      value = fallback;
    }
  }
  const set = useCallback(
    (next: T) => {
      writeStorage(key, JSON.stringify(next));
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [value, set];
}
