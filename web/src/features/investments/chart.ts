import { brDate } from "@/domain/dates";
import { axisMoney } from "@/features/reports/chartMath";
import type { HistoryRange } from "@/server/api/market-types";
import { formatPrice, momentDay, momentTime } from "./text";

// Scale and words of the price and portfolio charts. Pure functions.

/** Round values (1, 2, 2.5 or 5 × 10ⁿ apart) around the prices, without going down to zero: a price line lives near its range. */
export function priceTicks(min: number, max: number, intervals = 3): number[] {
  let [low, high] = [min, max];
  if (low === high) {
    const pad = Math.abs(low) * 0.05 || 1;
    [low, high] = [low - pad, high + pad];
  }
  const rough = (high - low) / intervals;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10);
  const first = Math.floor(low / step);
  return Array.from({ length: Math.ceil(high / step) - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** A price in reais as an axis label: "R$ 32,5", "R$ 2,5 mil", and coins worth less than a real with their digits. */
export const axisPrice = (reais: number) => (reais > 0 && reais < 1 ? formatPrice(reais) : axisMoney(Math.round(reais * 100)));

export type RangeOption = { value: HistoryRange; label: string; /** "no último mês". */ words: string };

export const RANGE_OPTIONS: RangeOption[] = [
  { value: "1d", label: "1D", words: "no dia" },
  { value: "1w", label: "1S", words: "na última semana" },
  { value: "1m", label: "1M", words: "no último mês" },
  { value: "3m", label: "3M", words: "nos últimos 3 meses" },
  { value: "6m", label: "6M", words: "nos últimos 6 meses" },
  { value: "1y", label: "1A", words: "no último ano" },
  { value: "5y", label: "5A", words: "nos últimos 5 anos" },
  { value: "max", label: "Máx", words: "desde o início" },
];

export const rangeWords = (range: HistoryRange) => RANGE_OPTIONS.find((r) => r.value === range)!.words;

/** A point of a chart: the time on one day, the day and time on a week, the day on the others. */
export function pointLabel(at: string, range: HistoryRange): string {
  if (range === "1d") return momentTime(at);
  if (range === "1w") return `${momentDay(at)} ${momentTime(at)}`;
  return brDate(at.slice(0, 10));
}
