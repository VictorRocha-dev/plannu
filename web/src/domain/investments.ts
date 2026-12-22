import { addDays, addMonths, addMonthsToDate, daysInMonth, firstDay, monthOf, type IsoDate, type YearMonth } from "./dates";
import { DEFAULT_CDI_RATE, isBusinessDay } from "./reserve";

// Investments: what each one is worth, from its moves and the market rates. Pure functions; money in cents, rates as fractions.

export const ASSET_CLASSES = ["fixed", "stock", "fii", "etf", "bdr", "crypto", "fund"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

/** Classes with a price on the market: quantity times price. The others are followed by their value. */
export const isQuoted = (c: AssetClass) => c !== "fixed" && c !== "fund";

export const FIXED_PRODUCTS = ["cdb", "lci", "lca", "treasury", "savings", "box", "debenture", "other"] as const;
export type FixedProduct = (typeof FIXED_PRODUCTS)[number];

export const INDEX_KINDS = ["cdi", "selic", "prefixed", "ipca", "savings"] as const;
export type IndexKind = (typeof INDEX_KINDS)[number];

export type FixedTerms = {
  index: IndexKind;
  /** Share of the CDI or Selic (1 = 100%); rate a year for `prefixed`; rate a year above the IPCA for `ipca`. Unused for `savings`. */
  rate: number;
  /** It stops yielding on this day. Null = no end. */
  maturity: IsoDate | null;
};

export type MoveKind = "buy" | "sell" | "dividend" | "value";

export type Move = {
  kind: MoveKind;
  date: IsoDate;
  /** Quoted classes only, on buys and sells. */
  quantity: number | null;
  /** Positive. On `value`, what the investment was worth on that day. */
  amount_cents: number;
  /** A sell that leaves nothing behind, whatever the estimate said. */
  closes?: boolean;
  /**
   * Sells: what the part sold had cost, fixed on the day it was registered, as a broker's note is. Rates published later
   * change the estimate of what is left, never a sell that already happened. Null = work it out now.
   */
  cost_out_cents?: number | null;
};

/** One published rate: a day for CDI, Selic and savings; the first day of the month for the IPCA. Oldest first. */
export type Rate = { date: IsoDate; value: number };
export type Rates = { cdi: Rate[]; selic: Rate[]; ipca: Rate[]; savings: Rate[] };
const BUSINESS_DAYS_A_YEAR = 252;
const DEFAULT_DAILY = (1 + DEFAULT_CDI_RATE) ** (1 / BUSINESS_DAYS_A_YEAR) - 1;
/** Poupança without a published rate: 0,5% a month. */
const DEFAULT_SAVINGS = 0.005;

function businessDays(from: IsoDate, until: IsoDate) {
  let n = 0;
  for (let day = from; day < until; day = addDays(day, 1)) if (isBusinessDay(day)) n++;
  return n;
}

/** Growth over the business days of [from, until): the money of a day yields for the next one. */
function dailyGrowth(rates: Rate[], share: number, from: IsoDate, until: IsoDate) {
  const first = rates[0];
  const last = rates.at(-1);
  if (!first || !last) return (1 + DEFAULT_DAILY * share) ** businessDays(from, until);
  let factor = 1;
  for (const r of rates) if (r.date >= from && r.date < until) factor *= 1 + r.value * share;
  // Days before the first or after the last published rate take the nearest one.
  const next = addDays(last.date, 1);
  const before = businessDays(from, until < first.date ? until : first.date);
  const after = businessDays(from > next ? from : next, until);
  return factor * (1 + first.value * share) ** before * (1 + last.value * share) ** after;
}

/** IPCA of [from, until), each month in proportion to its days. A month not published yet repeats the last one. */
function inflation(rates: Rate[], from: IsoDate, until: IsoDate) {
  const byMonth = new Map<YearMonth, number>(rates.map((r) => [monthOf(r.date), r.value]));
  const last = rates.at(-1);
  let factor = 1;
  for (let month = monthOf(from); firstDay(month) < until; month = addMonths(month, 1)) {
    const next = firstDay(addMonths(month, 1));
    const start = from > firstDay(month) ? from : firstDay(month);
    const end = until < next ? until : next;
    const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
    const rate = byMonth.get(month) ?? (last && month > monthOf(last.date) ? last.value : 0);
    factor *= (1 + rate) ** (days / daysInMonth(month));
  }
  return factor;
}

/** Poupança yields once a month, on the day of the deposit; deposits from the 29th on count from the 1st. */
function savingsGrowth(rates: Rate[], from: IsoDate, until: IsoDate) {
  const start = Number(from.slice(8, 10)) > 28 ? firstDay(addMonths(monthOf(from), 1)) : from;
  const byDate = new Map(rates.map((r) => [r.date, r.value]));
  const usual = rates.at(-1)?.value ?? DEFAULT_SAVINGS;
  let factor = 1;
  for (let i = 1; addMonthsToDate(start, i) <= until; i++) factor *= 1 + (byDate.get(addMonthsToDate(start, i - 1)) ?? usual);
  return factor;
}

/** What one real put in on `from` is worth on `until`, before taxes. With no terms (funds) it does not grow by itself. */
export function growth(terms: FixedTerms | null, rates: Rates, from: IsoDate, until: IsoDate): number {
  if (!terms) return 1;
  const end = terms.maturity && terms.maturity < until ? terms.maturity : until;
  if (end <= from) return 1;
  const aYear = () => (1 + terms.rate) ** (businessDays(from, end) / BUSINESS_DAYS_A_YEAR);
  switch (terms.index) {
    case "cdi":
      return dailyGrowth(rates.cdi, terms.rate, from, end);
    case "selic":
      return dailyGrowth(rates.selic, terms.rate, from, end);
    case "prefixed":
      return aYear();
    case "ipca":
      return inflation(rates.ipca, from, end) * aYear();
    case "savings":
      return savingsGrowth(rates.savings, from, end);
  }
}

export type Position = {
  /** Quoted classes; 0 for the others. */
  quantity: number;
  /** What the open part cost. */
  cost_cents: number;
  /** Followed classes: value on `until`. Null for the quoted ones, which need a price. */
  value_cents: number | null;
  /** Gain already taken by sells. */
  realized_cents: number;
  dividends_cents: number;
  /** Nothing left. */
  closed: boolean;
  /** Gain of each sell, by the index of its move in the list given. */
  gains: Map<number, number>;
};

const QUANTITY_SCALE = 1e8;
/** Quantities keep 8 decimals, enough for any coin. */
export const roundQuantity = (n: number) => Math.round(n * QUANTITY_SCALE) / QUANTITY_SCALE;

export type ClassShare = { class: AssetClass; value_cents: number; share: number };

/** Share of each class in the total, largest first. Empty classes are left out. */
export function allocation(items: { class: AssetClass; value_cents: number }[]): ClassShare[] {
  const total = items.reduce((sum, i) => sum + i.value_cents, 0);
  if (total <= 0) return [];
  return ASSET_CLASSES.map((c) => items.reduce((sum, i) => (i.class === c ? { ...sum, value_cents: sum.value_cents + i.value_cents } : sum), { class: c, value_cents: 0 }))
    .filter((c) => c.value_cents > 0)
    .map((c) => ({ ...c, share: c.value_cents / total }))
    .sort((a, b) => b.value_cents - a.value_cents);
}

/** Symbol of B3 or of a coin, as the providers take it. */
export const isSymbol = (s: string) => /^[A-Z0-9]{1,15}$/.test(s);
