"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { BudgetPlace, BudgetPlan } from "@/domain/budget";
import type { Account, Card, Category, Tag } from "@/domain/types";

/** Reference lists every form needs (accounts, cards, categories, tags) and the budget (null until it is created), loaded once by the root layout. */
export type Refs = { accounts: Account[]; cards: Card[]; categories: Category[]; tags: Tag[]; budget: BudgetPlan | null; /** Place in the budget of the newest lançamento of each category. */ lastPlaces: Record<number, BudgetPlace> };

const RefsContext = createContext<Refs>({ accounts: [], cards: [], categories: [], tags: [], budget: null, lastPlaces: {} });

export function RefsProvider({ value, children }: { value: Refs; children: ReactNode }) {
  return <RefsContext.Provider value={value}>{children}</RefsContext.Provider>;
}

export const useRefs = () => useContext(RefsContext);

/** Lookups by id. */
export function useLookup() {
  const refs = useRefs();
  const accounts = new Map(refs.accounts.map((a) => [a.id, a]));
  const cards = new Map(refs.cards.map((c) => [c.id, c]));
  const categories = new Map(refs.categories.map((c) => [c.id, c]));
  const tags = new Map(refs.tags.map((t) => [t.id, t]));
  return { ...refs, account: (id: number | null) => (id ? accounts.get(id) : undefined), card: (id: number | null) => (id ? cards.get(id) : undefined), category: (id: number | null) => (id ? categories.get(id) : undefined), tag: (id: number) => tags.get(id) };
}
