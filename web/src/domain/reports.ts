import { firstDay, type IsoDate } from "./dates";
import { invoiceDueDate } from "./invoice";
import type { Card, Transaction } from "./types";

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

/** `start`/`end` bound the sums; `label` may name days outside them. */
export type Period = { key: string; label: string; shortLabel: string; start: IsoDate; end: IsoDate };

export type ReportChild = { key: string; name: string; isParent: boolean; total: number; rows: ReportLine[] };
/** `total` is a magnitude: positive for both expenses and incomes. */
export type ReportGroup = { key: string; name: string; color: string; icon: string | null; total: number; share: number; children: ReportChild[] };
export type ReportSection = { kind: ReportKind; total: number; groups: ReportGroup[] };
type SeriesLine = { key: string; name: string; color: string; icon: string | null; values: number[] };
export type SeriesSection = { kind: ReportKind; lines: SeriesLine[] };

export type FlowRow = { key: string; label: string; income: number; expense: number; result: number; balance: number };

