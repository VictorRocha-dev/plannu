"use client";

import type { SelectOption } from "@/components/ui/Select";
import type { BudgetPart } from "@/domain/budget";
import type { Account, Card, Category } from "@/domain/types";
import { CategoryMark } from "./CategoryMark";
import { InstitutionMark } from "./InstitutionMark";
import { FREE_ICON, FREE_NAME, PartMark } from "./PartMark";
import { NO_PLACE } from "./transaction-form/budget-place";

// Select options with their leading marks, shared by the forms and the filters.

export const accountOption = (a: Pick<Account, "id" | "name" | "institution" | "color">): SelectOption => ({ value: `a${a.id}`, label: a.name, description: "Conta", leading: <InstitutionMark institution={a.institution} color={a.color} name={a.name} size={24} /> });
const cardOption = (c: Card): SelectOption => ({ value: `c${c.id}`, label: c.name.trim(), description: "Cartão de crédito", leading: <InstitutionMark shape="square" institution={c.institution} color={c.color} name={c.name} size={24} /> });

/** Accounts, then cards, under their headings. */
export const originOptions = (accounts: Account[], cards: Card[]): SelectOption[] => [
  ...accounts.map((a) => ({ ...accountOption(a), description: undefined, group: "Contas" })),
  ...cards.map((c) => ({ ...cardOption(c), description: undefined, group: "Cartões" })),
];

/** Parts of the budget and "Livre"; `withNone` adds the way out of them. */
export const placeOptions = (parts: BudgetPart[], withNone: boolean): SelectOption[] => [
  ...parts.map((p) => ({ value: String(p.id), label: p.name, leading: <PartMark icon={p.icon} color={p.color} size={28} /> })),
  { value: "free", label: FREE_NAME, leading: <PartMark icon={FREE_ICON} size={28} /> },
  ...(withNone ? [{ value: NO_PLACE, label: "Nenhuma parte", leading: <span aria-hidden="true" className="block size-7 rounded-full border border-dashed border-line-strong" /> }] : []),
];

/** Categories of one kind, each parent with its bubble followed by its subcategories, indented without one. */
export function categoryOptions(categories: Category[], kind: "expense" | "income"): SelectOption[] {
  const ofKind = categories.filter((c) => c.kind === kind && !c.archived);
  const parents = ofKind.filter((c) => !c.parent_id || !ofKind.some((p) => p.id === c.parent_id));
  const out: SelectOption[] = [];
  for (const p of parents.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
    const leading = <CategoryMark color={p.color} icon={p.icon} size={24} />;
    out.push({ value: String(p.id), label: p.name, leading });
    for (const child of ofKind.filter((c) => c.parent_id === p.id).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))) {
      out.push({ value: String(child.id), label: child.name, indent: true, parent: p.name, parentLeading: leading });
    }
  }
  return out;
}
