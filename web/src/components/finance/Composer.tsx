"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Transaction } from "@/domain/types";
import { TransactionDialog, type Kind, type Prefill } from "./TransactionDialog";

// One lançamento dialog for the whole app: pages open it to create (by kind) or to edit a row.
// Keyboard shortcuts: D (despesa), R (receita), T (transferência).

type Composer = { create: (kind: Kind, options?: Prefill) => void; edit: (t: Transaction) => void };
const ComposerContext = createContext<Composer>({ create: () => {}, edit: () => {} });
export const useComposer = () => useContext(ComposerContext);

export function ComposerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; kind: Kind; prefill?: Prefill; transaction: Transaction | null }>({ open: false, kind: "expense", transaction: null });
  const create = useCallback((kind: Kind, prefill?: Prefill) => setState({ open: true, kind, prefill, transaction: null }), []);
  const edit = useCallback((transaction: Transaction) => setState({ open: true, kind: "expense", transaction }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || state.open) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest("[role=dialog]"))) return;
      const kind = ({ d: "expense", r: "income", t: "transfer" } as const)[e.key.toLowerCase() as "d" | "r" | "t"];
      if (kind) {
        e.preventDefault();
        create(kind);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [create, state.open]);

  return (
    <ComposerContext.Provider value={{ create, edit }}>
      {children}
      <TransactionDialog open={state.open} kind={state.kind} prefill={state.prefill} transaction={state.transaction} onClose={() => setState((s) => ({ ...s, open: false }))} />
    </ComposerContext.Provider>
  );
}
