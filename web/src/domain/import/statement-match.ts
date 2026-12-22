// What the app already knows about the lines of a statement: which ones it already has (duplicates) and which category the
// person usually gives to that description. Pure, no I/O.

import type { IsoDate } from "../dates";
import type { StatementRow } from "./statement";
import { descriptionKey, descriptionWords, similarDescriptions } from "./statement-text";

/** A lançamento of the same account or card, with its amount as seen from it (signed). */
export type ExistingTransaction = {
  id: number;
  date: IsoDate;
  purchase_date: IsoDate;
  amount_cents: number;
  description: string;
  import_key: string | null;
};

export type Duplicate = { reason: "key" | "similar"; transaction_id: number };

/** Days between two ISO dates (absolute). */
const daysApart = (a: IsoDate, b: IsoDate) => Math.abs(Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)) - Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10))) / 86_400_000;

/**
 * Marks the rows the app already has. First the ones imported before (same key); then a lançamento with the same amount,
 * a date (or purchase date) up to `days` apart and a similar description, the closest date first. Each existing lançamento
 * stands for one row only: two equal coffees in the file and one in the app leave one of them new.
 */
export function findDuplicates(rows: StatementRow[], existing: ExistingTransaction[], days = 2): (Duplicate | null)[] {
  const used = new Set<number>();
  const byKey = new Map<string, ExistingTransaction[]>();
  for (const t of existing) if (t.import_key) byKey.set(t.import_key, [...(byKey.get(t.import_key) ?? []), t]);
  const out: (Duplicate | null)[] = rows.map((r) => {
    const hit = byKey.get(r.import_key)?.find((t) => !used.has(t.id));
    if (!hit) return null;
    used.add(hit.id);
    return { reason: "key", transaction_id: hit.id };
  });
  rows.forEach((r, i) => {
    if (out[i]) return;
    let best: { t: ExistingTransaction; gap: number } | null = null;
    for (const t of existing) {
      if (used.has(t.id) || t.amount_cents !== r.amount_cents) continue;
      const gap = Math.min(daysApart(t.date, r.date), daysApart(t.purchase_date, r.date));
      if (gap > days || !similarDescriptions(t.description, r.description)) continue;
      if (!best || gap < best.gap) best = { t, gap };
    }
    if (best) {
      used.add(best.t.id);
      out[i] = { reason: "similar", transaction_id: best.t.id };
    }
  });
  return out;
}

/** A past lançamento with a category, newest first. */
export type CategorizedTransaction = { description: string; amount_cents: number; category_id: number };

/**
 * The category most used by past lançamentos of similar description (same first meaningful words) and the same direction
 * (expense or income). Ties go to the newest. `allowed` keeps out archived or deleted categories and those of the other kind.
 */
export function suggestCategories(rows: { description: string; amount_cents: number }[], history: CategorizedTransaction[], allowed: (categoryId: number, income: boolean) => boolean): (number | null)[] {
  const tally = new Map<string, Map<number, { n: number; order: number }>>();
  const count = (key: string, id: number, order: number) => {
    if (!key) return;
    const ids = tally.get(key) ?? new Map<number, { n: number; order: number }>();
    const cur = ids.get(id);
    ids.set(id, { n: (cur?.n ?? 0) + 1, order: cur?.order ?? order });
    tally.set(key, ids);
  };
  const keysOf = (description: string, income: boolean) => {
    const words = descriptionWords(description);
    const side = income ? "+" : "-";
    const key = descriptionKey(description);
    return [key ? `${side}${key}` : "", words[0] && words[0].length >= 4 ? `${side}~${words[0]}` : ""];
  };
  history.forEach((h, order) => {
    if (!h.amount_cents) return;
    for (const key of keysOf(h.description, h.amount_cents > 0)) count(key, h.category_id, order);
  });
  return rows.map((r) => {
    const income = r.amount_cents > 0;
    for (const key of keysOf(r.description, income)) {
      const ids = key ? tally.get(key) : undefined;
      if (!ids) continue;
      const ranked = [...ids.entries()].filter(([id]) => allowed(id, income)).sort((a, b) => b[1].n - a[1].n || a[1].order - b[1].order);
      if (ranked.length) return ranked[0][0];
    }
    return null;
  });
}
