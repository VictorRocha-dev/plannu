import { addDays, todayIso, type IsoDate } from "@/domain/dates";
import { portfolioSeries, priceAt, seriesChange, type PricePoint, type SeriesPoint } from "@/domain/portfolio";
import { seriesHoldings } from "./investments";
import { growth } from "@/domain/investments";
import { historyOf, ibovespaOf, readRates, refreshRates } from "./market/store";
import { isIntraday, type HistoryRange, type MarketDataProvider } from "./market/types";
import type { Q } from "./sql";

// What the portfolio was worth over a range, from the history of each quoted investment and the rates of the fixed ones.

export type Evolution = {
  points: SeriesPoint[];
  /** What the investments earned in the range; money put in or taken out is left out. */
  change_cents: number;
  change_ratio: number | null;
  /** Some quoted investment had no history: it counts by its cost. */
  partial: boolean;
  /** First day of the line: later than the start of the range when the portfolio is younger than it. */
  since: string | null;
  /** For each point, what the investments had earned since the first one, as a fraction (as in `change_ratio`). */
  returns: (number | null)[];
  /** For each point, what R$ 1 at the first point would have become minus 1, in the CDI and in the Ibovespa. Null when unknown. */
  benchmarks: { cdi: (number | null)[]; ibovespa: (number | null)[] };
};

const RANGE_DAYS: Record<HistoryRange, number> = { "1d": 1, "1w": 7, "1m": 31, "3m": 92, "6m": 183, "1y": 365, "5y": 1826, max: 36500 };
/** Points of a series with no quoted investment, so the line has the shape of the range. */
const STEP_DAYS = (range: HistoryRange) => (RANGE_DAYS[range] > 400 ? 7 : 1);

function days(from: IsoDate, until: IsoDate, step: number): IsoDate[] {
  const out: IsoDate[] = [];
  for (let day = until; day >= from; day = addDays(day, -step)) out.unshift(day);
  return out;
}

/** Null while there is nothing invested. */
export async function readEvolution(q: Q, provider: MarketDataProvider, range: HistoryRange, today: IsoDate = todayIso()): Promise<Evolution | null> {
  const holdings = (await seriesHoldings(q)).filter((h) => h.first !== null);
  if (!holdings.length) return null;
  const first = holdings.reduce((min, h) => (h.first! < min ? h.first! : min), today);
  const from = range === "max" || addDays(today, -RANGE_DAYS[range]) < first ? first : addDays(today, -RANGE_DAYS[range]);

  const prices = new Map<string, PricePoint[]>();
  let partial = false;
  await Promise.all(
    holdings.map(async (h) => {
      if (!h.asset) return;
      const history = await historyOf(q, provider, h.asset, range);
      if (!history?.points.length) partial = true;
      prices.set(h.key, (history?.points ?? []).map((p) => ({ at: p.date, price: p.price })));
    }),
  );

  const quoted = [...prices.values()].flat().map((p) => p.at);
  const intraday = isIntraday(range);
  const moments = quoted.length ? [...new Set(quoted)].filter((at) => at.slice(0, 10) >= from).sort() : days(from, today, STEP_DAYS(range));
  // A daily line ends today even when the market has not opened yet.
  if (!intraday && moments.at(-1) !== today) moments.push(today);

  const [, ibovespa] = await Promise.all([refreshRates(q, provider, { cdi: from }, today), ibovespaOf(q, provider, range)]);
  const rates = await readRates(q);
  const points = portfolioSeries(holdings, prices, moments, rates).filter((p) => p.value_cents > 0 || p.cost_cents > 0);
  const change = seriesChange(points);
  const start = points[0];
  const cdiTerms = { index: "cdi" as const, rate: 1, maturity: null };
  const ibovPoints = (ibovespa?.points ?? []).map((p) => ({ at: p.date, price: p.price }));
  const ibovStart = start ? priceAt(ibovPoints, start.at) ?? ibovPoints[0]?.price ?? null : null;
  return {
    points,
    change_cents: change.cents,
    change_ratio: change.ratio,
    partial,
    since: start ? start.at.slice(0, 10) : null,
    returns: points.map((p) => (start ? seriesChange([start, p]).ratio : null)),
    benchmarks: {
      cdi: points.map((p) => (start && rates.cdi.length ? growth(cdiTerms, rates, start.at.slice(0, 10), p.at.slice(0, 10)) - 1 : null)),
      ibovespa: points.map((p) => {
        const price = priceAt(ibovPoints, p.at);
        return ibovStart && price !== null ? price / ibovStart - 1 : null;
      }),
    },
  };
}
