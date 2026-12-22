import { findInstitution } from "@/config/institutions";
import type { Account, Card, Category, Tag } from "@/domain/types";
import type { AccountInput, CardInput } from "@/server/api/accounts";
import type { CategoryInput } from "@/server/api/catalog";
import type { ItemResult, Op } from "@/server/api/onboarding";
import { CATEGORY_PRESETS, OWN_GROUP, TAG_PRESETS, type MoneyKind } from "./presets";

// What the person has answered so far in the first-use guide, and the pure rules over it. Every item keeps its saved id, so
// going back and confirming again updates it instead of creating another one.

export type GuideStep = "welcome" | "accounts" | "cards" | "income" | "expenses" | "tags";
export const GUIDE_STEPS: GuideStep[] = ["welcome", "accounts", "cards", "income", "expenses", "tags"];

/** The two steps of categories, by the kind each one handles. */
export const KIND_OF_STEP = { income: "income", expenses: "expense" } as const satisfies Partial<Record<GuideStep, MoneyKind>>;

type Saved = { /** Where it lives in the screen, whether saved or not. */ key: string; /** Its id in the API once saved. */ id: string | null; /** Taken out: it leaves the API when the step is confirmed. */ removed: boolean; /** What the API refused, until the next try. */ error: string | null };

export type AccountItem = Saved & { name: string; institution: string | null; color: string | null; kind: "checking" | "cash"; /** Cents. Only counts when the account is created. */ balance: number | null; /** The balance is already in the API. */ funded: boolean; /** The person typed the name: it stops following the institution. */ named: boolean };
export type CardItem = Saved & { name: string; institution: string | null; color: string | null; limit: number | null; closing: string; due: string; /** Key of the account that pays it. */ accountKey: string | null; named: boolean };
export type CategoryItem = Saved & { name: string; kind: MoneyKind; icon: string; color: string; group: string; on: boolean };
export type TagItem = Saved & { name: string; on: boolean };

export type Draft = { accounts: AccountItem[]; cards: CardItem[]; categories: CategoryItem[]; tags: TagItem[] };

/** What the API already holds when the guide opens. */
export type Existing = { accounts: Account[]; cards: Card[]; categories: Category[]; tags: Tag[] };

const saved = (key: string, id: string | null = null): Saved => ({ key, id, removed: false, error: null });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const newKey = (() => {
  let n = 0;
  return (prefix: string) => `${prefix}-${++n}`;
})();

/** Everything the person already made, so a guide picked up again shows it and never makes it twice. */
export function createDraft({ accounts, cards, categories, tags }: Existing): Draft {
  const own = categories.filter((c) => !c.system_key && !c.archived && !c.parent_id && c.kind !== "system");
  const taken = new Set<string>();
  const presets = CATEGORY_PRESETS.map((p): CategoryItem => {
    const found = own.find((c) => c.kind === p.kind && same(c.name, p.name));
    if (found) taken.add(found.id);
    return { ...saved(`cat-${p.kind}-${p.name}`, found?.id ?? null), name: found?.name ?? p.name, kind: p.kind, icon: found?.icon ?? p.icon, color: found?.color ?? p.color, group: p.group, on: true };
  });
  const others = own
    .filter((c) => !taken.has(c.id))
    .map((c): CategoryItem => ({ ...saved(`cat-${c.id}`, c.id), name: c.name, kind: c.kind as CategoryItem["kind"], icon: c.icon, color: c.color, group: OWN_GROUP, on: true }));
  const existingTags = tags.map((t): TagItem => ({ ...saved(`tag-${t.id}`, t.id), name: t.name, on: true }));
  const suggestedTags = TAG_PRESETS.filter((name) => !tags.some((t) => same(t.name, name))).map((name): TagItem => ({ ...saved(`tag-${name}`), name, on: false }));
  return {
    accounts: accounts
      .filter((a) => !a.archived)
      .map((a): AccountItem => ({ ...saved(`acc-${a.id}`, a.id), name: a.name, institution: a.institution, color: a.color, kind: a.kind === "cash" ? "cash" : "checking", balance: a.balance_cents, funded: true, named: true })),
    cards: cards
      .filter((c) => !c.archived)
      .map((c): CardItem => ({ ...saved(`card-${c.id}`, c.id), name: c.name, institution: c.institution, color: c.color, limit: c.limit_cents, closing: String(c.closing_day), due: String(c.due_day), accountKey: c.payment_account_id ? `acc-${c.payment_account_id}` : null, named: true })),
    categories: [...presets, ...others],
    tags: [...existingTags, ...suggestedTags],
  };
}

/** Whether the person had already made something (the welcome says so). */
export const hasProgress = (draft: Draft) => draft.accounts.length + draft.cards.length > 0 || draft.categories.some((c) => c.id) || draft.tags.some((t) => t.id);

export const visible = <T extends Saved>(items: T[]) => items.filter((i) => !i.removed);

/** Takes an item out: one never saved just leaves, one saved waits for the step to be confirmed. */
export const takeOut = <T extends Saved>(items: T[], key: string): T[] => items.flatMap((i) => (i.key !== key ? i : i.id ? [{ ...i, removed: true, error: null }] : []));

export const patch = <T extends Saved>(items: T[], key: string, change: Partial<T>): T[] => items.map((i) => (i.key === key ? { ...i, ...change, error: null } : i));

// New items.

export function newAccount(institution: string | null, kind: AccountItem["kind"] = "checking"): AccountItem {
  const bank = findInstitution(institution);
  return { ...saved(newKey("acc")), name: bank?.name ?? (kind === "cash" ? "Carteira" : ""), institution: kind === "cash" ? "carteira" : institution, color: null, kind, balance: null, funded: false, named: false };
}

export function newCard(institution: string | null, accountKey: string | null): CardItem {
  const bank = findInstitution(institution);
  return { ...saved(newKey("card")), name: bank ? `${bank.name}` : "", institution, color: null, limit: null, closing: "", due: "", accountKey, named: false };
}

export const newCategory = ({ name, icon, color }: { name: string; icon: string; color: string }, kind: CategoryItem["kind"]): CategoryItem => ({ ...saved(newKey("cat")), name: name.trim(), kind, icon, color, group: OWN_GROUP, on: true });

/**
 * The icon the person picked for an account or card. The name follows the institution (Banco do Brasil gives "Banco do Brasil")
 * until the person types one of their own; a custom icon never changes the name.
 */
export function withMark<T extends { name: string; named: boolean; institution: string | null; color: string | null }>(item: T, mark: { institution: string | null; color: string | null }): T {
  const bank = findInstitution(mark.institution);
  return { ...item, ...mark, name: !item.named && bank ? bank.name : item.name };
}

export const newTag = (name: string): TagItem => ({ ...saved(newKey("tag")), name: name.trim(), on: true });

/** The tag the person typed, unless it is already there (any case): then that one is turned on. */
export function addTag(tags: TagItem[], name: string): TagItem[] {
  const text = name.trim();
  if (!text) return tags;
  const found = tags.find((t) => !t.removed && same(t.name, text));
  return found ? patch(tags, found.key, { on: true }) : [...tags, newTag(text)];
}

// Rules.

export const MAX_NAME = 60;

export const nameProblem = (name: string) => (!name.trim() ? "Informe um nome." : name.trim().length > MAX_NAME ? `Use até ${MAX_NAME} letras.` : null);

const dayOk = (day: string) => Number.isInteger(Number(day)) && Number(day) >= 1 && Number(day) <= 31 && day !== "";

export function isStepValid(step: GuideStep, draft: Draft): boolean {
  switch (step) {
    case "welcome":
      return true;
    case "accounts": {
      const items = visible(draft.accounts);
      return items.length > 0 && items.every((a) => !nameProblem(a.name));
    }
    case "cards": {
      const items = visible(draft.cards);
      return items.length > 0 && items.every((c) => !nameProblem(c.name) && dayOk(c.closing) && dayOk(c.due));
    }
    case "income":
    case "expenses": {
      const ticked = draft.categories.filter((c) => c.kind === KIND_OF_STEP[step] && c.on && !c.removed);
      return ticked.length > 0 && ticked.every((c) => !nameProblem(c.name));
    }
    case "tags":
      return draft.tags.some((t) => t.on) && draft.tags.filter((t) => t.on).every((t) => !nameProblem(t.name));
  }
}

/** Saved items that were switched off still leave the API. */
const leaving = <T extends Saved & { on?: boolean }>(item: T) => item.removed || item.on === false;

// What each step sends: one operation per item that has something to do.

export function accountOps(draft: Draft): Op<AccountInput>[] {
  return draft.accounts.map((a) => ({
    key: a.key,
    id: a.id,
    remove: a.removed,
    input: { name: a.name, institution: a.institution, color: a.color, kind: a.kind, initial_balance_cents: a.funded ? undefined : (a.balance ?? 0) },
  }));
}

/** A card pays from an account that is already saved: `ids` maps the key of each account to its id. */
export function cardOps(draft: Draft): Op<CardInput>[] {
  const ids = new Map(draft.accounts.map((a) => [a.key, a.id]));
  return draft.cards.map((c) => ({
    key: c.key,
    id: c.id,
    remove: c.removed,
    input: { name: c.name, institution: c.institution, color: c.color, limit_cents: c.limit ?? 0, closing_day: Number(c.closing), due_day: Number(c.due), payment_account_id: (c.accountKey && ids.get(c.accountKey)) || null },
  }));
}

/** Unticked suggestions that were never saved have nothing to send. */
export function categoryOps(draft: Draft, kind: MoneyKind): Op<CategoryInput>[] {
  return draft.categories
    .filter((c) => c.kind === kind && (c.on || c.id))
    .map((c) => ({ key: c.key, id: c.id, remove: leaving(c), input: { name: c.name, kind: c.kind, color: c.color, icon: c.icon } }));
}

export function tagOps(draft: Draft): Op<{ name: string }>[] {
  return draft.tags.filter((t) => t.on || t.id).map((t) => ({ key: t.key, id: t.id, remove: leaving(t), input: { name: t.name } }));
}

/**
 * Puts the answers of a step into the draft: ids for what was saved, the refusal on what was not, gone for what was removed.
 * An unticked item that was removed stays in the list, unticked and without an id, so it can be ticked again.
 */
export function applyResults<T extends Saved & { on?: boolean }>(items: T[], results: ItemResult[]): T[] {
  const byKey = new Map(results.map((r) => [r.key, r]));
  return items.flatMap((item) => {
    const r = byKey.get(item.key);
    if (!r) return [item];
    if (r.error) return [{ ...item, error: r.error }];
    if (r.removed) return item.removed ? [] : [{ ...item, id: null, error: null }];
    return [{ ...item, id: r.id ?? item.id, error: null }];
  });
}

export const failures = (results: ItemResult[]) => results.filter((r) => r.error).length;

/** What the done screen counts. */
export const totals = (draft: Draft) => ({
  accounts: visible(draft.accounts).filter((a) => a.id).length,
  cards: visible(draft.cards).filter((c) => c.id).length,
  categories: draft.categories.filter((c) => c.on && c.id).length,
  tags: draft.tags.filter((t) => t.on && t.id).length,
});
