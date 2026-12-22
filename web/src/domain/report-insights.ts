import { compareIds } from "./ids";
import { addMonths, daysInMonth, monthOf, type IsoDate, type YearMonth } from "./dates";
import { categorySection, reportKindOf, type ReportChild, type ReportGroup, type ReportKind, type ReportRow } from "./reports";
import type { Category } from "./types";

// Rules of Compromissos and Comparar meses, as pure functions over report rows. Amounts are positive cents, for money in and out.

// ---------------------------------------------------------------- commitments

export type CommitmentMonth = { month: YearMonth; installments: number; fixed: number; total: number; income: number };

export type InstallmentPlan = {
  /** series_id */
  key: string;
  description: string;
  category_id: string | null;
  account_id: string | null;
  card_id: string | null;
  /** Value of the next installment. */
  amount: number;
  nextNumber: number | null;
  count: number | null;
  /** How many remain, and what they add up to. */
  left: number;
  owed: number;
  /** Month the last one is charged. */
  lastMonth: YearMonth;
};

export type FixedExpense = { key: string; description: string; category_id: string | null; account_id: string | null; card_id: string | null; amount: number; nextDate: IsoDate };

export type Commitments = { months: CommitmentMonth[]; plans: InstallmentPlan[]; fixed: FixedExpense[] };

const byText = (a: string, b: string) => a.localeCompare(b, "pt-BR");

/** Rows of each series, the next one to be charged first. */
function seriesOf(rows: ReportRow[]): [key: string, rows: ReportRow[]][] {
  const series = new Map<string, ReportRow[]>();
  for (const row of rows) {
    const key = row.series_id ?? `row:${row.id}`;
    const list = series.get(key);
    if (list) list.push(row);
    else series.set(key, [row]);
  }
  for (const list of series.values()) {
    list.sort((a, b) => a.report_date.localeCompare(b.report_date) || (a.installment_number ?? 0) - (b.installment_number ?? 0) || compareIds(a.id, b.id));
  }
  return [...series];
}

/**
 * Installments and fixed expenses already entered from `from` on, over `count` months. Takes rows on the "invoice" basis.
 * The months sum everything; what is left of a plan and the next date of a fixed expense skip the rows `isSettled` tells are paid.
 */
export function commitments(rows: ReportRow[], from: YearMonth, count = 12, isSettled: (row: ReportRow) => boolean = () => false): Commitments {
  const ahead = rows.filter((r) => monthOf(r.report_date) >= from);
  const months = Array.from({ length: count }, (_, i): CommitmentMonth => ({ month: addMonths(from, i), installments: 0, fixed: 0, total: 0, income: 0 }));
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const row of ahead) {
    const month = byMonth.get(monthOf(row.report_date));
    if (!month) continue;
    const kind = reportKindOf(row);
    if (kind === "income") month.income += row.amount_cents;
    if (kind !== "expense" || !row.series_kind) continue;
    month[row.series_kind === "installment" ? "installments" : "fixed"] -= row.amount_cents;
    month.total -= row.amount_cents;
  }

  const expenses = (kind: "installment" | "fixed") => seriesOf(ahead.filter((r) => reportKindOf(r) === "expense" && r.series_kind === kind && !isSettled(r)));
  const plans = expenses("installment").map(([key, list]): InstallmentPlan => {
    const [next] = list;
    return {
      key,
      description: next.description,
      category_id: next.category_id,
      account_id: next.account_id,
      card_id: next.card_id,
      amount: -next.amount_cents,
      nextNumber: next.installment_number,
      count: next.installment_total,
      left: list.length,
      owed: list.reduce((sum, r) => sum - r.amount_cents, 0),
      lastMonth: monthOf(list[list.length - 1].report_date),
    };
  });
  const fixed = expenses("fixed").map(([key, [next]]): FixedExpense => ({
    key,
    description: next.description,
    category_id: next.category_id,
    account_id: next.account_id,
    card_id: next.card_id,
    amount: -next.amount_cents,
    nextDate: next.report_date,
  }));
  return {
    months,
    plans: plans.sort((a, b) => a.lastMonth.localeCompare(b.lastMonth) || b.owed - a.owed || byText(a.description, b.description)),
    fixed: fixed.sort((a, b) => b.amount - a.amount || byText(a.description, b.description)),
  };
}

// ---------------------------------------------------------------- month comparison

export type ComparisonChild = { key: string; name: string; isParent: boolean; now: number; before: number; diff: number };
export type Comparison = {
  key: string;
  name: string;
  color: string;
  icon: string | null;
  now: number;
  before: number;
  diff: number;
  /** `diff` over `before`; null when there was nothing to compare with. */
  change: number | null;
  children: ComparisonChild[];
};
export type ComparisonSection = { kind: ReportKind; now: number; before: number; diff: number; change: number | null; up: Comparison[]; down: Comparison[]; same: Comparison[] };
/** Another month, before or after, or the mean of the last ones. */
export type CompareWith = YearMonth | "average";

export const AVERAGE_MONTHS = 6;

/** Day both sides stop at: today's day while `month` is the current month and not at its last day; otherwise null. */
export function comparableDay(month: YearMonth, today: IsoDate): number | null {
  const day = Number(today.slice(8, 10));
  return month === monthOf(today) && day < daysInMonth(month) ? day : null;
}

/** Months in the mean: from the first one with any expense or income, so a short history is not diluted. */
function averageDivisor(rows: ReportRow[], month: YearMonth): number {
  for (let n = AVERAGE_MONTHS; n > 1; n--) {
    const candidate = addMonths(month, -n);
    if (rows.some((r) => reportKindOf(r) !== null && monthOf(r.report_date) === candidate)) return n;
  }
  return 1;
}

const compared = (now: number, before: number) => ({ now, before, diff: now - before, change: before > 0 ? (now - before) / before : null });
const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);

function compareChildren(now: ReportChild[], before: ReportChild[], divisor: number): ComparisonChild[] {
  const children = new Map<string, ComparisonChild>();
  for (const { key, name, isParent, total } of now) children.set(key, { key, name, isParent, now: total, before: 0, diff: total });
  for (const { key, name, isParent, total } of before) {
    const current = children.get(key)?.now ?? 0;
    const mean = Math.round(total / divisor) || 0;
    children.set(key, { key, name, isParent, now: current, before: mean, diff: current - mean });
  }
  return [...children.values()].filter((c) => c.now !== 0 || c.before !== 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || byText(a.name, b.name));
}

/** Categories of `month` against another month, or against the mean of the ones before it. */
export function compareMonths(rows: ReportRow[], categories: Category[], kind: ReportKind, args: { month: YearMonth; with: CompareWith; untilDay?: number | null }): ComparisonSection {
  const { month, untilDay } = args;
  const average = args.with === "average";
  const divisor = average ? averageDivisor(rows, month) : 1;
  const counted = untilDay ? rows.filter((r) => Number(r.report_date.slice(8, 10)) <= untilDay) : rows;
  const groupsOf = (from: YearMonth, to: YearMonth) => {
    const inRange = counted.filter((r) => monthOf(r.report_date) >= from && monthOf(r.report_date) <= to);
    return new Map(categorySection(inRange, categories, kind).groups.map((g) => [g.key, g]));
  };
  const now = groupsOf(month, month);
  const before = average ? groupsOf(addMonths(month, -AVERAGE_MONTHS), addMonths(month, -1)) : groupsOf(args.with, args.with);

  const all = [...new Map<string, ReportGroup>([...before, ...now]).values()]
    .map(({ key, name, color, icon }): Comparison => {
      const children = compareChildren(now.get(key)?.children ?? [], before.get(key)?.children ?? [], divisor);
      return { key, name, color, icon, ...compared(sum(children, (c) => c.now), sum(children, (c) => c.before)), children };
    })
    .filter((c) => c.now !== 0 || c.before !== 0)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || byText(a.name, b.name));
  return {
    kind,
    ...compared(sum(all, (c) => c.now), sum(all, (c) => c.before)),
    up: all.filter((c) => c.diff > 0),
    down: all.filter((c) => c.diff < 0),
    same: all.filter((c) => c.diff === 0),
  };
}
