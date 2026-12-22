import "server-only";
import type { IsoDate, YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { apiFetch } from "../api-client";
import { flag, query } from "./http";
import type { WithApiIds } from "./types";

// What the home reads from the reports of the Spring API: month totals, "Maiores gastos" and the sheet behind a slice.
// "A pagar" and "A receber" (pendingItems) and the card summaries are in the transactions adapter.

export type DateBasis = "installment" | "purchase" | "invoice";

/** `category_id` null = "Sem categoria". Signed: expenses are negative. */
export type CategoryTotal = { category_id: string | null; total_cents: number; count: number };

/** Month totals as the dashboard shows them (cash basis). `expense` is negative. */
export async function monthTotals(month: YearMonth): Promise<{ income: number; expense: number }> {
  const t = await apiFetch<{ incomeCents: number; expenseCents: number }>(`/reports/overview/month-totals${query({ month })}`);
  return { income: t.incomeCents, expense: t.expenseCents };
}

/**
 * Totals by category in a period, biggest first. For card items the date can be the installment date, the purchase date or the
 * invoice due date. Subcategories are not rolled into their parent.
 */
export async function categoryTotals(args: { start: IsoDate; end: IsoDate; kind: "expense" | "income"; basis: DateBasis; accounts?: string[]; cards?: string[]; tags?: string[] }): Promise<CategoryTotal[]> {
  const rows = await apiFetch<{ categoryId: string | null; totalCents: number; count: number }[]>(
    `/reports/overview/category-totals${query({
      start: args.start,
      end: args.end,
      kind: args.kind.toUpperCase(),
      basis: args.basis.toUpperCase(),
      accountIds: args.accounts,
      cardIds: args.cards,
      tagIds: args.tags,
    })}`,
  );
  return rows.map((r) => ({ category_id: r.categoryId, total_cents: r.totalCents, count: r.count }));
}

type ExpensePayload = {
  id: string;
  description: string;
  reportDate: string;
  date: string;
  amountCents: number;
  paid: boolean;
  accountId: string | null;
  cardId: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
};

/**
 * The month's expenses in some categories, card purchases by purchase date (the sheet behind a "Maiores gastos" slice).
 * `null` stands for "Sem categoria". The API answers a short row, so what it does not say is null here (see the report).
 */
export async function categoryExpenses(month: YearMonth, categoryIds: (string | null)[]): Promise<WithApiIds<Transaction>[]> {
  const ids = categoryIds.filter((id): id is string => id !== null);
  const rows = await apiFetch<ExpensePayload[]>(`/reports/overview/category-expenses${query({ month, categoryIds: ids, uncategorized: categoryIds.includes(null) })}`);
  return rows.map((r) => ({
    id: r.id,
    type: "expense",
    description: r.description,
    amount_cents: r.amountCents,
    date: r.date,
    // The report date of a card purchase is the day it was made; an account item has one date.
    purchase_date: r.reportDate,
    paid: flag(r.paid),
    account_id: r.accountId,
    to_account_id: null,
    card_id: r.cardId,
    invoice_month: null,
    category_id: null,
    notes: null,
    series_id: null,
    series_kind: null,
    installment_number: r.installmentNumber,
    installment_total: r.installmentTotal,
    tag_ids: null,
  }));
}
