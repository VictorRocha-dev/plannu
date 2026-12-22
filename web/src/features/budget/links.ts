import type { BudgetPlace } from "@/domain/budget";
import { isId } from "@/domain/ids";
import { monthOf, type IsoDate, type YearMonth } from "@/domain/dates";

// Addresses of the budget screens. The current month stays out of the URL, as in MonthNav.

/** Last piece of /orcamento/[parte] for what is not a saved part. */
export const FREE_SLUG = "livre";
export const NONE_SLUG = "sem-parte";

/** Month of `?mes=`; anything that is not a month falls back to the current one. */
export const monthFromSearch = (value: string | string[] | undefined, today: IsoDate): YearMonth => (typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : monthOf(today));

export function budgetHref(month: YearMonth, today: IsoDate, part?: string | typeof FREE_SLUG | typeof NONE_SLUG): string {
  const path = part === undefined ? "/orcamento" : `/orcamento/${part}`;
  return month === monthOf(today) ? path : `${path}?mes=${month}`;
}

/** Place behind the last piece of the URL. Undefined when it is none. */
export function placeFromSlug(slug: string): BudgetPlace | undefined {
  if (slug === FREE_SLUG) return "free";
  if (slug === NONE_SLUG) return null;
  return isId(slug) ? slug : undefined;
}
