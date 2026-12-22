'use client';

import { createContext, useContext } from 'react';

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
