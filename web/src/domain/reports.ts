import { addDays, addMonths, daysInMonth, firstDay, lastDay, monthLabel, monthOf, monthShort, MONTH_SHORT, parseYm, type IsoDate, type YearMonth } from "./dates";
import { compareIds } from "./ids";
import { invoiceDueDate } from "./invoice";
import type { Card, Category, Tag, Transaction } from "./types";

// Report rules (Relatórios), as pure functions over rows already loaded. Amounts are signed cents.

export type ReportBasis = "invoice" | "purchase" | "installment";
export type ReportKind = "expense" | "income";
export type Granularity = "daily" | "weekly" | "monthly" | "cumulative";

/** A transaction with the day the report counts it on. */
export type ReportRow = Transaction & { report_date: IsoDate };

/** What a report lists of a transaction (the lists behind the totals): the API sends no more than this. */
export type ReportLine = Pick<ReportRow, "id" | "description" | "date" | "report_date" | "amount_cents" | "paid" | "account_id" | "card_id" | "installment_number" | "installment_total">;

// ---------------------------------------------------------------- classification

/** Section of a row: money out or money in. Transfers, bill payments and balance adjustments count in neither. */
export function reportKindOf(t: Pick<Transaction, "type">): ReportKind | null {
  if (t.type === "expense" || t.type === "income") return t.type;
  return null;
}

/**
 * Day a row counts on. The basis only moves card items: account items always use their own date, even when they are
 * installments (a car installment in its own month is listed under every basis).
 */
export function reportDate(t: Pick<Transaction, "card_id" | "date" | "purchase_date" | "invoice_month">, basis: ReportBasis, card?: Pick<Card, "closing_day" | "due_day">): IsoDate {
  if (t.card_id === null || basis === "installment") return t.date;
  if (basis === "purchase") return t.purchase_date;
  if (!t.invoice_month) return t.date;
  return card ? invoiceDueDate(t.invoice_month, { closingDay: card.closing_day, dueDay: card.due_day }) : firstDay(t.invoice_month);
}

// ---------------------------------------------------------------- periods

/** `start`/`end` bound the sums; `label` may name days outside them (see weeksOf). */
export type Period = { key: string; label: string; shortLabel: string; start: IsoDate; end: IsoDate };

const dayMonth = (date: IsoDate) => `${date.slice(8, 10)} ${MONTH_SHORT[Number(date.slice(5, 7)) - 1]}`;

function daysOf(month: YearMonth): Period[] {
  return Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = addDays(firstDay(month), i);
    const [y, m, d] = date.split("-");
    return { key: date, label: `${d}/${m}/${y}`, shortLabel: `${d}/${m}`, start: date, end: date };
  });
}

/**
 * Monday to Sunday weeks touching the month. The label names the whole week ("30 Nov à 06 Dez") but only the days inside
 * the month are summed: the first week of Dec 2026 leaves 30 Nov out.
 */
function weeksOf(month: YearMonth): Period[] {
  const first = firstDay(month);
  const last = lastDay(month);
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weeks: Period[] = [];
  for (let monday = addDays(first, -weekday); monday <= last; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    const label = `${dayMonth(monday)} à ${dayMonth(sunday)}`;
    weeks.push({ key: monday, label, shortLabel: label, start: monday < first ? first : monday, end: sunday > last ? last : sunday });
  }
  return weeks;
}

/** The 12 months ending in `month`. */
function monthsUntil(month: YearMonth): Period[] {
  return Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(month, i - 11);
    return { key: m, label: monthLabel(m), shortLabel: monthShort(m), start: firstDay(m), end: lastDay(m) };
  });
}

/** The month as a single row ("Nov de 2026"), for the "acumulado" view. */
function wholeMonth(month: YearMonth): Period {
  const { year, month: n } = parseYm(month);
  const label = `${MONTH_SHORT[n - 1]} de ${year}`;
  return { key: month, label, shortLabel: label, start: firstDay(month), end: lastDay(month) };
}

export function periodsFor(granularity: Granularity, month: YearMonth): Period[] {
  if (granularity === "weekly") return weeksOf(month);
  if (granularity === "monthly") return monthsUntil(month);
  if (granularity === "cumulative") return [wholeMonth(month)];
  return daysOf(month);
}

/** Months a set of periods spans. */
export const monthRange = (periods: Period[]): { from: YearMonth; to: YearMonth } => ({ from: monthOf(periods[0].start), to: monthOf(periods[periods.length - 1].end) });

const periodIndex = (periods: Period[], date: IsoDate) => periods.findIndex((p) => date >= p.start && date <= p.end);

// ---------------------------------------------------------------- categories and tags

export type ReportChild = { key: string; name: string; isParent: boolean; total: number; rows: ReportLine[] };
/** `total` is a magnitude: positive for both expenses and incomes. */
export type ReportGroup = { key: string; name: string; color: string; icon: string | null; total: number; share: number; children: ReportChild[] };
export type ReportSection = { kind: ReportKind; total: number; groups: ReportGroup[] };
type DraftGroup = Omit<ReportGroup, "share">;

const FALLBACK_COLOR = "9ca3af";
const byTotal = (a: { total: number; name: string }, b: { total: number; name: string }) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR");

function toSection(kind: ReportKind, groups: DraftGroup[]): ReportSection {
  const total = groups.reduce((sum, g) => sum + g.total, 0);
  return { kind, total, groups: groups.map((g) => ({ ...g, share: total ? g.total / total : 0 })).sort(byTotal) };
}

/** Totals by parent category, biggest first, with the subcategories inside (the parent's own items come last). */
export function categorySection(rows: ReportRow[], categories: Category[], kind: ReportKind): ReportSection {
  const sign = kind === "expense" ? -1 : 1;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, DraftGroup>();
  for (const row of rows) {
    if (reportKindOf(row) !== kind) continue;
    const category = row.category_id === null ? undefined : byId.get(row.category_id);
    const parent = (category?.parent_id && byId.get(category.parent_id)) || category;
    const key = String(parent?.id ?? "none");
    let group = groups.get(key);
    if (!group) {
      group = { key, name: parent?.name ?? "Sem categoria", color: parent?.color ?? FALLBACK_COLOR, icon: parent?.icon ?? null, total: 0, children: [] };
      groups.set(key, group);
    }
    const childKey = String(category?.id ?? "none");
    let child = group.children.find((c) => c.key === childKey);
    if (!child) {
      child = { key: childKey, name: category?.name ?? group.name, isParent: childKey === key, total: 0, rows: [] };
      group.children.push(child);
    }
    child.rows.push(row);
    child.total += row.amount_cents * sign;
    group.total += row.amount_cents * sign;
  }
  for (const group of groups.values()) group.children.sort((a, b) => Number(a.isParent) - Number(b.isParent) || byTotal(a, b));
  return toSection(kind, [...groups.values()]);
}

/** Tags have no color of their own: each keeps one from this set. */
const TAG_COLORS = ["3b82f6", "f97316", "0f766e", "a855f7", "eab308", "ec4899", "10b981", "6366f1", "ef4444", "06b6d4"];

const tagIdsOf = (row: Transaction) => (row.tag_ids ? row.tag_ids.split(",") : []);

/** The tag's place among the tags in the order they were created: its colour, as the numbering of the ids gave before. */
const tagRankOf = (tags: Pick<Tag, "id">[]) => {
  const order = new Map([...tags].sort((a, b) => compareIds(a.id, b.id)).map((t, i) => [t.id, i + 1]));
  return (id: string) => order.get(id) ?? 0;
};

/** Totals by tag. A row with two tags counts in both; untagged rows are left out. */
export function tagSection(rows: ReportRow[], tags: Pick<Tag, "id" | "name">[], kind: ReportKind): ReportSection {
  const sign = kind === "expense" ? -1 : 1;
  const names = new Map(tags.map((t) => [t.id, t.name]));
  const tagRank = tagRankOf(tags);
  const groups = new Map<string, DraftGroup>();
  for (const row of rows) {
    if (reportKindOf(row) !== kind) continue;
    for (const id of tagIdsOf(row)) {
      const name = names.get(id);
      if (name === undefined) continue;
      let group = groups.get(id);
      if (!group) {
        const key = String(id);
        group = { key, name, color: TAG_COLORS[tagRank(id) % TAG_COLORS.length], icon: null, total: 0, children: [{ key, name, isParent: true, total: 0, rows: [] }] };
        groups.set(id, group);
      }
      group.total += row.amount_cents * sign;
      group.children[0].total = group.total;
      group.children[0].rows.push(row);
    }
  }
  return toSection(kind, [...groups.values()]);
}

/** Whether some row is counted in more than one tag, so the tag totals add up to more than the money moved. */
export const hasSharedTags = (rows: ReportRow[]) => rows.some((r) => reportKindOf(r) !== null && tagIdsOf(r).length > 1);

type SeriesLine = { key: string; name: string; color: string; icon: string | null; values: number[] };
export type SeriesSection = { kind: ReportKind; lines: SeriesLine[] };

/** One line of totals per group, over the periods. */
export function sectionSeries(section: ReportSection, periods: Period[]): SeriesSection {
  const sign = section.kind === "expense" ? -1 : 1;
  return {
    kind: section.kind,
    lines: section.groups.map(({ key, name, color, icon, children }) => {
      const values = periods.map(() => 0);
      for (const row of children.flatMap((c) => c.rows)) {
        const i = periodIndex(periods, row.report_date);
        if (i >= 0) values[i] += row.amount_cents * sign;
      }
      return { key, name, color, icon, values };
    }),
  };
}

// ---------------------------------------------------------------- cash flow

/** Money moved on a day, signed for the accounts being reported. A balance `adjustment` changes the balance but is neither money in nor out. */
export type Movement = { date: IsoDate; amount_cents: number; adjustment?: number };
export type FlowRow = { key: string; label: string; income: number; expense: number; result: number; balance: number };

/** Entradas, Saídas, Resultado and Saldo per period, from the balance before the first one. */
export function flowRows(movements: Movement[], periods: Period[], opening: number): FlowRow[] {
  const sums = periods.map(() => ({ income: 0, expense: 0, adjustment: 0 }));
  for (const m of movements) {
    const sum = sums[periodIndex(periods, m.date)];
    if (!sum) continue;
    if (m.adjustment) sum.adjustment += m.amount_cents;
    else if (m.amount_cents > 0) sum.income += m.amount_cents;
    else sum.expense += m.amount_cents;
  }
  let balance = opening;
  return periods.map(({ key, label }, i) => {
    const { income, expense, adjustment } = sums[i];
    balance += income + expense + adjustment;
    return { key, label, income, expense, result: income + expense, balance };
  });
}
