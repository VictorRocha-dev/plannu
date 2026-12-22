import type { YearMonth } from "@/domain/dates";

// Math of the home's "Maiores gastos": donut slices, shares and the categories behind a row.

/** Categories the list shows; the ring shows them all. */
export const TOP_COUNT = 5;

/** One category of the widget, subcategories already rolled into their parent; `total` is positive cents. */
export type TopRow = { id: number | null; total: number };

/** A row on the ring: its share of the month and where it starts and ends (fractions of a turn, clockwise from the top). */
export type TopSlice = TopRow & { share: number; from: number; to: number };

/** Slices in the order of the rows; empty when nothing was spent. */
export function topSlices(rows: TopRow[]): TopSlice[] {
  const sum = rows.reduce((s, r) => s + r.total, 0);
  if (sum <= 0) return [];
  let acc = 0;
  return rows.map((r) => {
    const from = acc / sum;
    acc += r.total;
    return { ...r, share: r.total / sum, from, to: acc / sum };
  });
}

/** "32%", as the widget's list shows it. */
export const sharePercent = (share: number) => `${Math.round(share * 100)}%`;

/** The category and its subcategories (the ones the widget rolls into it); `[null]` for "Sem categoria". */
export function categoryFamily(id: number | null, categories: { id: number; parent_id: number | null }[]): (number | null)[] {
  if (id === null) return [null];
  return [id, ...categories.filter((c) => c.parent_id === id).map((c) => c.id)];
}

/** Relatórios › Categorias of the month, filtered by those categories (it counts card purchases by purchase date by default). */
export function categoryReportHref(month: YearMonth, family: (number | null)[]): string {
  const ids = family.filter((id): id is number => id !== null);
  return ids.length ? `/relatorios?mes=${month}&cat=${ids.join(",")}` : `/relatorios?mes=${month}`;
}
