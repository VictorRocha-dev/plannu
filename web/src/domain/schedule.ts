import { addDays, addMonthsToDate, type IsoDate } from "./dates";

export type Periodicity = "daily" | "weekly" | "biweekly" | "monthly" | "bimonthly" | "quarterly" | "semiannual" | "yearly";

export const PERIODICITY_LABELS: Record<Periodicity, string> = {
  daily: "Dias",
  weekly: "Semanas",
  biweekly: "Quinzenas",
  monthly: "Meses",
  bimonthly: "Bimestres",
  quarterly: "Trimestres",
  semiannual: "Semestres",
  yearly: "Anos",
};

const MONTH_STEP: Partial<Record<Periodicity, number>> = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, yearly: 12 };
const DAY_STEP: Partial<Record<Periodicity, number>> = { daily: 1, weekly: 7, biweekly: 15 };

/** Date of occurrence `index` (0 = the first) of a series starting at `start`. Months keep the day, clamped. */
export function occurrenceDate(start: IsoDate, periodicity: Periodicity, index: number): IsoDate {
  const months = MONTH_STEP[periodicity];
  if (months) return addMonthsToDate(start, months * index);
  return addDays(start, (DAY_STEP[periodicity] ?? 30) * index);
}

/** How many occurrences of a fixed (endless) series are written ahead: about five years. */
export function fixedHorizon(periodicity: Periodicity): number {
  const months = MONTH_STEP[periodicity];
  if (months) return Math.ceil(60 / months);
  return Math.ceil((5 * 365) / (DAY_STEP[periodicity] ?? 30));
}
