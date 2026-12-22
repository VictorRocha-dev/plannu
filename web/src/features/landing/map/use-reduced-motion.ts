import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (change: () => void) => {
  const query = matchMedia(QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};

/** Whether the visitor asked for less motion. The server never knows, so the first render is the one with motion and it is corrected right after, without a hydration mismatch. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);
}
