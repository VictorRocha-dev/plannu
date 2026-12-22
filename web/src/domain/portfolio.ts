import type { IsoDate } from "./dates";
import { isQuoted, positionOf, type AssetClass, type FixedTerms, type Move, type Rates } from "./investments";

// What the whole portfolio was worth over time, and which investments moved the most. Pure functions; money in cents.

export type SeriesHolding = {
  key: string;
  class: AssetClass;
  terms: FixedTerms | null;
  /** In the order they happened, with the cost of each sell fixed. */
  moves: Move[];
};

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

/**
 * Value and cost at each moment. A quoted investment with no price yet at a moment counts by what it cost, so the line
 * does not jump when its history starts later than the purchase.
 */
export function portfolioSeries(holdings: SeriesHolding[], prices: Map<string, PricePoint[]>, moments: string[], rates: Rates): SeriesPoint[] {
  return moments.map((at) => {
    const day: IsoDate = at.slice(0, 10);
    let value = 0;
    let cost = 0;
    let flow = 0;
    for (const h of holdings) {
      for (const m of h.moves) if (m.date <= day && (m.kind === "buy" || m.kind === "sell")) flow += m.kind === "buy" ? m.amount_cents : -m.amount_cents;
      const position = positionOf(h.class, h.terms, h.moves, rates, day);
      cost += position.cost_cents;
      if (!isQuoted(h.class)) value += position.value_cents ?? 0;
      else {
        const price = priceAt(prices.get(h.key) ?? [], at);
        value += price === null ? position.cost_cents : Math.round(position.quantity * price * 100);
      }
    }
    return { at, value_cents: value, cost_cents: cost, flow_cents: flow };
  });
}

/** What the investments themselves earned between the first and the last point: money put in or taken out is left out. */
export function seriesChange(points: SeriesPoint[]): { cents: number; ratio: number | null } {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return { cents: 0, ratio: null };
  const cents = last.value_cents - first.value_cents - (last.flow_cents - first.flow_cents);
  // Money put in during the range also worked for it.
  const base = first.value_cents + Math.max(0, last.flow_cents - first.flow_cents);
  return { cents, ratio: base > 0 ? cents / base : null };
}

export type Mover = { id: number; ratio: number };

/** The ones that went up the most and the ones that went down the most, `size` of each. Ratios of zero are left out. */
export function highlights(items: { id: number; ratio: number | null }[], size = 3): { up: Mover[]; down: Mover[] } {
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
