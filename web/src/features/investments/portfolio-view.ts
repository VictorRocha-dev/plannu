import { addMonths, monthOf, type IsoDate, type YearMonth } from "@/domain/dates";
import { allocation, isQuoted, type AssetClass } from "@/domain/investments";
import { groupShares, highlights } from "@/domain/portfolio";
import { normalizeText } from "@/lib/text";
import type { Holding, Portfolio } from "@/server/api/investments";
import { CLASS_INFO } from "./classes";
import type { ShareItem } from "./ShareDonut";
import { resultShare } from "./text";

// What the pages of the area read from the portfolio: shares, highlights, the list as filtered and sorted. Pure functions.

/** Colors for the sectors, from the class palette first; never green. */
const SECTOR_COLORS = ["5468dc", "ec5f1f", "1f8fb8", "c23f86", "a070e0", "b8501f", "8c7f9e", "d0445c", "3f73a8", "7a6fb0"];

export const openHoldings = (portfolio: Pick<Portfolio, "holdings">) => portfolio.holdings.filter((h) => !h.closed);

export function classShares(holdings: Holding[]): ShareItem[] {
  return allocation(holdings).map((s) => ({ key: s.class, label: CLASS_INFO[s.class].title, color: CLASS_INFO[s.class].color, value_cents: s.value_cents, share: s.share }));
}

/** The kind of business; fixed income and funds go by their class, and the unknown ones are "Outros". */
export function sectorOf(h: Pick<Holding, "class" | "sector">): string {
  if (h.class === "fixed" || h.class === "fund") return CLASS_INFO[h.class].title;
  return h.sector && h.sector !== "Outros" ? h.sector : "Outros";
}

export function sectorShares(holdings: Holding[]): ShareItem[] {
  return groupShares(holdings.map((h) => ({ group: sectorOf(h), value_cents: h.value_cents }))).map((s, i) => ({
    key: s.group,
    label: s.group,
    color: s.group === "Outros" ? "8a93ad" : SECTOR_COLORS[i % SECTOR_COLORS.length],
    value_cents: s.value_cents,
    share: s.share,
  }));
}

export type MoverMode = "day" | "total";

/** Change of one holding: of the price since yesterday, or of the value since it was bought. */
const moverRatio = (h: Holding, mode: MoverMode) => (mode === "day" ? h.day_ratio : resultShare(h.result_cents, h.cost_cents));

/** The ones that went up and down the most, with their holdings. */
export function portfolioMovers(holdings: Holding[], mode: MoverMode, size = 3) {
  const byId = new Map(holdings.map((h) => [h.id, h]));
  const items = holdings.filter((h) => mode === "total" || isQuoted(h.class)).map((h) => ({ id: h.id, ratio: moverRatio(h, mode) }));
  const { up, down } = highlights(items, size);
  const pick = (list: { id: string; ratio: number }[]) => list.map((m) => ({ holding: byId.get(m.id)!, ratio: m.ratio }));
  return { up: pick(up), down: pick(down) };
}

/** Change of the whole portfolio since yesterday, as a fraction of what it was worth then. */
export function dayRatio(portfolio: Pick<Portfolio, "value_cents" | "day_cents">): number | null {
  if (portfolio.day_cents === null) return null;
  const before = portfolio.value_cents - portfolio.day_cents;
  return before > 0 ? portfolio.day_cents / before : null;
}

export const SORTS = {
  value: "Maior valor",
  smallest: "Menor valor",
  best: "Maior rendimento",
  worst: "Menor rendimento",
  day: "Maior alta hoje",
  name: "Nome (A a Z)",
} as const;
export type SortKey = keyof typeof SORTS;

export type ListFilter = { text: string; assetClass: AssetClass | null; sector: string | null; sort: SortKey };

const titleOf = (h: Holding) => (isQuoted(h.class) ? (h.symbol ?? h.name) : h.name);

export function filterHoldings(holdings: Holding[], { text, assetClass, sector, sort }: ListFilter): Holding[] {
  const wanted = normalizeText(text.trim());
  const ratio = (h: Holding) => resultShare(h.result_cents, h.cost_cents) ?? 0;
  const compare: Record<SortKey, (a: Holding, b: Holding) => number> = {
    value: (a, b) => b.value_cents - a.value_cents,
    smallest: (a, b) => a.value_cents - b.value_cents,
    best: (a, b) => ratio(b) - ratio(a),
    worst: (a, b) => ratio(a) - ratio(b),
    day: (a, b) => (b.day_ratio ?? -Infinity) - (a.day_ratio ?? -Infinity),
    name: (a, b) => titleOf(a).localeCompare(titleOf(b), "pt-BR"),
  };
  return holdings
    .filter((h) => !assetClass || h.class === assetClass)
    .filter((h) => !sector || sectorOf(h) === sector)
    .filter((h) => !wanted || normalizeText(`${h.symbol ?? ""} ${h.name} ${h.account_name ?? ""}`).includes(wanted))
    .sort(compare[sort]);
}

export type MonthDividends = { month: YearMonth; cents: number; count: number };

/** Proventos received in each of the last 12 months, the current one last, from the moves the person registered. */
export function monthlyDividends(holdings: Pick<Holding, "moves">[], today: IsoDate): MonthDividends[] {
  const current = monthOf(today);
  const months: MonthDividends[] = Array.from({ length: 12 }, (_, i) => ({ month: addMonths(current, i - 11), cents: 0, count: 0 }));
  const at = new Map(months.map((m) => [m.month, m]));
  for (const h of holdings)
    for (const move of h.moves) {
      const month = move.kind === "dividend" ? at.get(monthOf(move.date)) : undefined;
      if (!month) continue;
      month.cents += move.amount_cents;
      month.count += 1;
    }
  return months;
}

export type Concentration = { top: Holding[]; share: number; count: number };

/** How much of the portfolio the biggest investments hold. Null with nothing invested. */
export function concentration(holdings: Holding[], size = 5): Concentration | null {
  const total = holdings.reduce((sum, h) => sum + Math.max(0, h.value_cents), 0);
  if (total <= 0) return null;
  const top = [...holdings].sort((a, b) => b.value_cents - a.value_cents).slice(0, size);
  return { top, share: top.reduce((sum, h) => sum + Math.max(0, h.value_cents), 0) / total, count: holdings.length };
}

/** Where a buy falls in a series of moments (days or ISO times): the first point on or after its day; null outside the series. */
export function pointIndexOf(moments: string[], date: IsoDate): number | null {
  if (!moments.length || date < moments[0].slice(0, 10) || date > moments.at(-1)!.slice(0, 10)) return null;
  const i = moments.findIndex((at) => at.slice(0, 10) >= date);
  return i < 0 ? null : i;
}
