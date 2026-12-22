import "server-only";
import type { YearMonth } from "@/domain/dates";
import type { Commitments, ComparisonSection } from "@/domain/report-insights";
import type { FlowRow, Granularity, Period, ReportBasis, ReportKind, ReportLine, ReportSection, SeriesSection } from "@/domain/reports";
import { apiFetch } from "../api-client";
import { flag, lower, query } from "./http";
import type { Schemas } from "./types";

// Relatórios over the Spring API. The API groups, sums, cuts the periods and compares months; the screens get what they
// used to work out from rows, in the same shapes (domain/reports.ts and domain/report-insights.ts).

/** Filters of the category report and its lines view. Ids are the API's UUIDs. */
export type CategoryReportArgs = {
  month: YearMonth;
  basis: ReportBasis;
  /** Exact categories: a parent id stands for its own items only. */
  categories?: string[];
  accounts?: string[];
  cards?: string[];
  paid?: boolean;
};

type RowPayload = Schemas["ReportRowResponse"];
type SectionPayload = Schemas["ReportSectionResponse"];
type SeriesSectionPayload = Schemas["SeriesSectionResponse"];
type ComparisonGroupPayload = Schemas["ComparisonGroupResponse"];
type ComparisonSectionPayload = Schemas["ComparisonSectionResponse"];

const upper = (value: string) => value.toUpperCase();

const toRow = (r: RowPayload): ReportLine => ({
  id: r.id,
  description: r.description,
  date: r.date,
  report_date: r.reportDate,
  amount_cents: r.amountCents,
  paid: flag(r.paid),
  account_id: r.accountId,
  card_id: r.cardId,
  installment_number: r.installmentNumber,
  installment_total: r.installmentTotal,
});

const toSection = (s: SectionPayload): ReportSection => ({
  kind: lower<ReportKind>(s.kind),
  total: s.totalCents,
  groups: s.groups.map((g) => ({
    key: g.key,
    name: g.name,
    color: g.color,
    icon: g.icon,
    total: g.totalCents,
    share: g.share,
    children: g.children.map((c) => ({ key: c.key, name: c.name, isParent: c.isParent, total: c.totalCents, rows: c.rows.map(toRow) })),
  })),
});

const filters = (args: CategoryReportArgs) => ({ month: args.month, basis: upper(args.basis), categoryIds: args.categories, accountIds: args.accounts, cardIds: args.cards, paid: args.paid });

/** Categorias: expenses and incomes of a month by category, with the transactions behind each one. Answers [expenses, incomes]. */
export async function categoryReport(args: CategoryReportArgs): Promise<ReportSection[]> {
  const r = await apiFetch<Schemas["CategoryReportResponse"]>(`/reports/categories${query(filters(args))}`);
  return [toSection(r.expenses), toSection(r.incomes)];
}

/** Categorias, as lines: the periods and one line per category in each, [expenses, incomes]. */
export async function categorySeries(args: CategoryReportArgs & { period: Granularity }): Promise<{ periods: Period[]; sections: SeriesSection[] }> {
  const r = await apiFetch<Schemas["CategorySeriesResponse"]>(`/reports/categories/series${query({ ...filters(args), period: upper(args.period) })}`);
  const section = (s: SeriesSectionPayload): SeriesSection => ({ kind: lower<ReportKind>(s.kind), lines: s.lines.map((l) => ({ key: l.key, name: l.name, color: l.color, icon: l.icon, values: l.valuesCents })) });
  return {
    periods: r.periods.map((p) => ({ key: p.key, label: p.label, shortLabel: p.shortLabel, start: p.start, end: p.end })),
    sections: [section(r.expenses), section(r.incomes)],
  };
}

/** Tags: expenses and incomes of a month by tag, [expenses, incomes]. `sharedTags`: the tag totals add up to more than the money moved. */
export async function tagReport(args: { month: YearMonth; basis: ReportBasis }): Promise<{ sections: ReportSection[]; sharedTags: boolean }> {
  const r = await apiFetch<Schemas["TagReportResponse"]>(`/reports/tags${query({ month: args.month, basis: upper(args.basis) })}`);
  return { sections: [toSection(r.expenses), toSection(r.incomes)], sharedTags: r.sharedTags };
}

/**
 * Fluxo de caixa (and the report of one account): Entradas, Saídas, Resultado and Saldo per period.
 * `expense` is negative. Over all accounts, or over one (`account`, whose transfers are money in or out).
 */
export async function cashFlowRows(args: { month: YearMonth; period: Granularity; account?: string; includeUnpaid?: boolean }): Promise<FlowRow[]> {
  const rows = await apiFetch<Schemas["FlowRowResponse"][]>(`/reports/cash-flow${query({ month: args.month, period: upper(args.period), accountId: args.account, includeUnpaid: args.includeUnpaid ?? false })}`);
  return rows.map((r) => ({ key: r.key, label: r.label, income: r.incomeCents, expense: r.expenseCents, result: r.resultCents, balance: r.balanceCents }));
}

/** Compromissos: installments and fixed expenses already entered, 12 months from the month. */
export async function commitmentsReport(month: YearMonth): Promise<Commitments> {
  const r = await apiFetch<Schemas["CommitmentsResponse"]>(`/reports/commitments${query({ month })}`);
  return {
    months: r.months.map((m) => ({ month: m.month, installments: m.installmentsCents, fixed: m.fixedCents, total: m.totalCents, income: m.incomeCents })),
    plans: r.plans.map((p) => ({
      key: p.key,
      description: p.description,
      category_id: p.categoryId,
      account_id: p.accountId,
      card_id: p.cardId,
      amount: p.amountCents,
      nextNumber: p.nextNumber,
      count: p.count,
      left: p.left,
      owed: p.owedCents,
      lastMonth: p.lastMonth,
    })),
    fixed: r.fixed.map((f) => ({ key: f.key, description: f.description, category_id: f.categoryId, account_id: f.accountId, card_id: f.cardId, amount: f.amountCents, nextDate: f.nextDate })),
  };
}

const toComparison = (g: ComparisonGroupPayload): ComparisonSection["up"][number] => ({
  key: g.key,
  name: g.name,
  color: g.color,
  icon: g.icon,
  now: g.nowCents,
  before: g.beforeCents,
  diff: g.diffCents,
  change: g.change,
  children: g.children.map((c) => ({ key: c.key, name: c.name, isParent: c.isParent, now: c.nowCents, before: c.beforeCents, diff: c.diffCents })),
});

const toComparisonSection = (s: ComparisonSectionPayload): ComparisonSection => ({
  kind: lower<ReportKind>(s.kind),
  now: s.nowCents,
  before: s.beforeCents,
  diff: s.diffCents,
  change: s.change,
  up: s.up.map(toComparison),
  down: s.down.map(toComparison),
  same: s.same.map(toComparison),
});

export type ComparisonResult = { first: YearMonth | "media"; second: YearMonth; day: number | null; expenses: ComparisonSection; incomes: ComparisonSection };

/**
 * Comparar meses: the categories of `second` against another month, or against the mean of the six months before it
 * (`first` = "media"). `day` is the day both sides stop at while one month is running; it is there even with
 * `wholeMonth`, so the screen can offer the switch back.
 */
export async function comparisonReport(args: { first: YearMonth | "media"; second: YearMonth; basis: ReportBasis; wholeMonth?: boolean }): Promise<ComparisonResult> {
  const ask = (wholeMonth: boolean) =>
    apiFetch<Schemas["ComparisonReportResponse"]>(`/reports/comparison${query({ first: args.first === "media" ? "average" : args.first, second: args.second, basis: upper(args.basis), wholeMonth })}`);
  // With whole months the API sends no day: a second call (up to today) tells the day the toggle offers.
  const [result, cut] = await Promise.all([ask(args.wholeMonth ?? false), args.wholeMonth ? ask(false) : null]);
  return {
    first: args.first,
    second: args.second,
    day: (cut ?? result).day,
    expenses: toComparisonSection(result.expenses),
    incomes: toComparisonSection(result.incomes),
  };
}
