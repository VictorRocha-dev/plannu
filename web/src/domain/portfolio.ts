// Series of the portfolio and which investments moved the most (the API computes the values). Pure functions; money in cents.

/** Close of each quoted investment by `key`, oldest first. `at` is a day, or a moment for the ranges of one day or one week. */
export type PricePoint = { at: string; price: number };

export type SeriesPoint = {
  at: string;
  value_cents: number;
  /** What the open part had cost at that moment. */
  cost_cents: number;
  /** Money put in minus money taken out, up to that moment. */
  flow_cents: number;
};

/** Last price at or before `at`; null before the first one. */
export function priceAt(points: PricePoint[], at: string): number | null {
  let found: number | null = null;
  for (const p of points) {
    if (p.at > at) break;
    found = p.price;
  }
  return found;
}

export type Mover = { id: string; ratio: number };

/** The ones that went up the most and the ones that went down the most, `size` of each. Ratios of zero are left out. */
export function highlights(items: { id: string; ratio: number | null }[], size = 3): { up: Mover[]; down: Mover[] } {
  const known = items.filter((i): i is Mover => i.ratio !== null && Number.isFinite(i.ratio));
  return {
    up: known.filter((i) => i.ratio > 0).sort((a, b) => b.ratio - a.ratio).slice(0, size),
    down: known.filter((i) => i.ratio < 0).sort((a, b) => a.ratio - b.ratio).slice(0, size),
  };
}

/** Share of each group in the total, largest first. */
export function groupShares<T extends string>(items: { group: T; value_cents: number }[]): { group: T; value_cents: number; share: number }[] {
  const totals = new Map<T, number>();
  for (const i of items) totals.set(i.group, (totals.get(i.group) ?? 0) + i.value_cents);
  const total = [...totals.values()].reduce((sum, v) => sum + v, 0);
  if (total <= 0) return [];
  return [...totals]
    .filter(([, value]) => value > 0)
    .map(([group, value]) => ({ group, value_cents: value, share: value / total }))
    .sort((a, b) => b.value_cents - a.value_cents);
}
