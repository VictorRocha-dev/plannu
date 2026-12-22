import { addDays, type IsoDate } from "@/domain/dates";
import type { HistoryRange } from "@/server/api/market-types";
import { RANGE_OPTIONS, rangeWords } from "../chart";
import { useMarket } from "../useMarket";

// The portfolio over a range, as GET /api/investments/evolution answers it (src/server/evolution.ts).

export type EvolutionData = {
  points: { at: string; value_cents: number; cost_cents: number; flow_cents: number }[];
  change_cents: number;
  change_ratio: number | null;
  partial: boolean;
  /** First day of the line (yyyy-mm-dd): later than the start of the range when the portfolio is younger than it. */
  since: string | null;
  /** Return of the portfolio since the first point, one per point. */
  returns: (number | null)[];
  /** The same for R$ 1 in the CDI and in the Ibovespa; null when unknown. */
  benchmarks: { cdi: (number | null)[]; ibovespa: (number | null)[] };
};

/** "Máx" is left out: the portfolio's own history starts at its first buy. */
export const EVOLUTION_RANGES = RANGE_OPTIONS.filter((r) => r.value !== "max");

/** Null while there is nothing invested; no request without a range. */
export const useEvolution = (range: HistoryRange | null) => useMarket<EvolutionData | null>(range ? `/api/investments/evolution?range=${range}` : null);

/** The last known value of a series. */
export const lastOf = (values: (number | null)[] | undefined) => {
  for (let i = (values?.length ?? 0) - 1; i >= 0; i--) if (values![i] !== null && Number.isFinite(values![i])) return values![i];
  return null;
};

/** Days in each range, as the server counts them. */
const RANGE_DAYS: Record<HistoryRange, number> = { "1d": 1, "1w": 7, "1m": 31, "3m": 92, "6m": 183, "1y": 365, "5y": 1826, max: 36500 };

/** Below this many points a line says more about the drawing than about the money: the panel shows the numbers instead. */
export const FEW_POINTS = 5;

/** A comparison with the CDI and the Ibovespa over less than this many days is noise. */
export const COMPARE_MIN_DAYS = 7;

const dayMonth = (date: IsoDate) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** The real period of the line in words: "desde 14/12" when the portfolio is younger than the range, else "nos últimos 6 meses". */
export function periodWords(range: HistoryRange, since: string | null, today: IsoDate): string {
  if (!since || range === "1d") return rangeWords(range);
  if (since >= today) return "hoje";
  return since > addDays(today, -RANGE_DAYS[range]) ? `desde ${dayMonth(since)}` : rangeWords(range);
}

/** Whole days the line covers, from its first point to its last. */
export function periodDays(data: Pick<EvolutionData, "points">): number {
  const first = data.points[0]?.at.slice(0, 10);
  const last = data.points.at(-1)?.at.slice(0, 10);
  if (!first || !last) return 0;
  return Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000);
}
