// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import "server-only";
import { firstDay, lastDay, type YearMonth } from "@/domain/dates";
import { reportDate, type Movement, type ReportBasis, type ReportRow } from "@/domain/reports";
import type { Transaction } from "@/domain/types";
import { getQ } from "./db";
import { cardInvoices, listCards } from "./repo";

// Queries of the Relatórios screen. The rules live in domain/reports.ts.

const ROW_COLUMNS = `t.id, t.type, t.description, t.amount_cents, t.date, t.purchase_date, t.paid, t.account_id, t.to_account_id, t.card_id,
  t.invoice_month, t.category_id, t.notes, t.series_id, t.series_kind, t.installment_number, t.installment_total,
  (SELECT group_concat(tag_id) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tag_ids`;

const marks = (values: unknown[]) => values.map(() => "?").join(",");

/** Month a row counts in; must agree with `reportDate`. */
const MONTH_EXPR: Record<ReportBasis, string> = {
  installment: "substr(t.date, 1, 7)",
  purchase: "substr(CASE WHEN t.card_id IS NULL THEN t.date ELSE t.purchase_date END, 1, 7)",
  invoice: "CASE WHEN t.card_id IS NULL THEN substr(t.date, 1, 7) ELSE coalesce(t.invoice_month, substr(t.date, 1, 7)) END",
};

export type ReportRowsArgs = {
  from: YearMonth;
  to: YearMonth;
  basis: ReportBasis;
  /** Exact categories: a parent id stands for its own items only. */
  categories?: number[];
  accounts?: number[];
  cards?: number[];
  paid?: boolean;
};

/** Expenses and incomes (paid or not) of a range of months, newest first. */
export async function reportRows(args: ReportRowsArgs): Promise<ReportRow[]> {
  const q = await getQ();
  const where = ["t.type IN ('expense', 'income')", `${MONTH_EXPR[args.basis]} BETWEEN ? AND ?`];
  const params: (string | number)[] = [args.from, args.to];
  if (args.categories?.length) {
    where.push(`t.category_id IN (${marks(args.categories)})`);
    params.push(...args.categories);
  }
  const origins: string[] = [];
  if (args.accounts?.length) {
    origins.push(`t.account_id IN (${marks(args.accounts)})`);
    params.push(...args.accounts);
  }
  if (args.cards?.length) {
    origins.push(`t.card_id IN (${marks(args.cards)})`);
    params.push(...args.cards);
  }
  if (origins.length) where.push(`(${origins.join(" OR ")})`);
  if (args.paid !== undefined) {
    where.push("t.paid = ?");
    params.push(args.paid ? 1 : 0);
  }
  const [rows, cards] = await Promise.all([q.all<Transaction>(`SELECT ${ROW_COLUMNS} FROM transactions t WHERE ${where.join(" AND ")}`, params), listCards({ includeArchived: true })]);
  const cardById = new Map(cards.map((c) => [c.id, c]));
  return rows
    .map((t) => ({ ...t, report_date: reportDate(t, args.basis, t.card_id === null ? undefined : cardById.get(t.card_id)) }))
    .sort((a, b) => b.report_date.localeCompare(a.report_date) || b.id - a.id);
}

export type CashFlow = { opening: number; movements: Movement[] };

/**
 * Cash movements of a range of months and the balance before it. Card purchases only count when their bill is paid.
 * Over all accounts, transfers cancel out and are left out; for one account, they are money in or out.
 * With `includeUnpaid`, pending items count on their date and open card bills on their due date.
 */
export async function cashFlow(args: { from: YearMonth; to: YearMonth; account?: number; includeUnpaid?: boolean }): Promise<CashFlow> {
  const q = await getQ();
  const start = firstDay(args.from);
  const end = lastDay(args.to);
  const paid = args.includeUnpaid ? "" : "AND t.paid = 1";
  const rows = args.account
    ? await q.all<Movement>(
        `SELECT t.date, CASE WHEN t.type = 'transfer' AND t.account_id = ? THEN -t.amount_cents ELSE t.amount_cents END AS amount_cents, t.type = 'adjustment' AS adjustment
         FROM transactions t WHERE (t.account_id = ? OR t.to_account_id = ?) AND t.date <= ? ${paid}`,
        [args.account, args.account, args.account, end],
      )
    : await q.all<Movement>(`SELECT t.date, t.amount_cents, t.type = 'adjustment' AS adjustment FROM transactions t WHERE t.account_id IS NOT NULL AND t.type <> 'transfer' AND t.date <= ? ${paid}`, [end]);
  if (args.includeUnpaid) rows.push(...(await openBills(args.account)).filter((m) => m.date <= end));
  return {
    opening: rows.reduce((sum, m) => (m.date < start ? sum + m.amount_cents : sum), 0),
    movements: rows.filter((m) => m.date >= start),
  };
}

/** What is still owed on each card bill, on its due date (from the card's payment account). */
async function openBills(account?: number): Promise<Movement[]> {
  const cards = (await listCards()).filter((c) => !account || c.payment_account_id === account);
  const invoices = (await Promise.all(cards.map(cardInvoices))).flat();
  return invoices.map((i) => ({ date: i.due_date, amount_cents: i.total_cents + i.paid_cents })).filter((m) => m.amount_cents < 0);
}

export const billKey = (card: number, month: YearMonth | null) => `${card}:${month}`;

/** Card bills with something still owed. Card items are always "paid", so only their bill tells whether the money left. */
export async function openBillKeys(): Promise<Set<string>> {
  const invoices = (await Promise.all((await listCards({ includeArchived: true })).map(cardInvoices))).flat();
  return new Set(invoices.filter((i) => i.total_cents + i.paid_cents < 0).map((i) => billKey(i.card_id, i.month)));
}
