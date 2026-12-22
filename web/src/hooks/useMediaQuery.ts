import { useSyncExternalStore } from 'react';

/** `serverValue` is used for the server render and hydration; pick the common case to avoid a visible flip. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    onChange => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}
