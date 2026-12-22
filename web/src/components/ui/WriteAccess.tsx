'use client';

import { createContext, useCallback, useContext } from 'react';

/**
 * Whether the plan lets the person change things. Decided once (from GET /billing) and read by the shared entry points: a
 * dialog marked `writes` does not open while `readOnly` and asks the provider to explain instead (`invite`). The API still
 * refuses every write; this only keeps the person from filling in a form that cannot be saved.
 */
export interface WriteAccess {
  readOnly: boolean;
  invite: () => void;
}

export const WriteAccessContext = createContext<WriteAccess>({ readOnly: false, invite: () => undefined });

export const useWriteAccess = () => useContext(WriteAccessContext);

/** For handlers that change data without a dialog (a toggle, a star, a quick add): `if (blocked()) return;` explains and stops while the plan is inactive. */
export function useWriteGuard(): () => boolean {
  const { readOnly, invite } = useWriteAccess();
  return useCallback(() => {
    if (readOnly) invite();
    return readOnly;
  }, [readOnly, invite]);
}
