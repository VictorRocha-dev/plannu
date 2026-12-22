// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import "server-only";
import { addMonths, addMonthsToDate, firstDay, lastDay, monthOf, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import { invoiceClosingDate, invoiceDueDate, invoiceMonthFor } from "@/domain/invoice";
import type { Account, Card, CardSummary, Category, Invoice, Tag, Transaction } from "@/domain/types";
import { withAttachmentCounts } from "./attachments";
import { getQ } from "./db";

// Read side: every screen gets its data from here (server components).

/** One placeholder per value of an IN list: values never go into the SQL text. */
const marks = (values: readonly unknown[]) => values.map(() => "?").join(",");

const TX_COLUMNS = `t.id, t.type, t.description, t.amount_cents, t.date, t.purchase_date, t.paid, t.account_id, t.to_account_id, t.card_id,
  t.invoice_month, t.category_id, t.notes, t.series_id, t.series_kind, t.installment_number, t.installment_total, t.reserve_kind, t.investment_kind, t.budget_rule, t.budget_part_id,
  (SELECT group_concat(tag_id) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tag_ids`;

/** Effect of a row on one account: transfers leave the source and enter the destination. */
const ACCOUNT_DELTA = (alias = "t") =>
  `CASE WHEN ${alias}.type = 'transfer' THEN (CASE WHEN ${alias}.account_id = a.id THEN -${alias}.amount_cents ELSE ${alias}.amount_cents END) ELSE ${alias}.amount_cents END`;

export async function listAccounts(options: { includeArchived?: boolean; until?: IsoDate } = {}): Promise<Account[]> {
  const q = await getQ();
  const until = options.until ?? lastDay(monthOf(todayIso()));
  return q.all<Account>(
    `SELECT a.*,
       coalesce((SELECT sum(${ACCOUNT_DELTA()}) FROM transactions t WHERE (t.account_id = a.id OR t.to_account_id = a.id) AND t.paid = 1), 0) AS balance_cents,
       coalesce((SELECT sum(${ACCOUNT_DELTA()}) FROM transactions t WHERE (t.account_id = a.id OR t.to_account_id = a.id) AND (t.paid = 1 OR t.date <= ?)), 0) AS forecast_cents
     FROM accounts a ${options.includeArchived ? "" : "WHERE a.archived = 0"}
     ORDER BY a.archived, a.position, a.name`,
    [until],
  );
}

/** One account with its balance, archived or not. */
export async function getAccount(id: number): Promise<Account | undefined> {
  return (await listAccounts({ includeArchived: true })).find((a) => a.id === id);
}

export async function listCards(options: { includeArchived?: boolean } = {}): Promise<Card[]> {
  const q = await getQ();
  return q.all<Card>(`SELECT * FROM cards ${options.includeArchived ? "" : "WHERE archived = 0"} ORDER BY archived, position, name`);
}

export async function getCard(id: number): Promise<Card | undefined> {
  const q = await getQ();
  return q.get<Card>("SELECT * FROM cards WHERE id = ?", [id]);
}

/** Invoice totals for a card: purchases (negative) and what was paid, per due month. */
export async function cardInvoices(card: Card): Promise<Invoice[]> {
  const q = await getQ();
  const rows = await q.all<{ month: string; total: number; paid: number }>(
    `SELECT invoice_month AS month,
       coalesce(sum(CASE WHEN type <> 'invoice_payment' THEN amount_cents END), 0) AS total,
       coalesce(-sum(CASE WHEN type = 'invoice_payment' AND paid = 1 THEN amount_cents END), 0) AS paid
     FROM transactions WHERE card_id = ? AND invoice_month IS NOT NULL GROUP BY invoice_month ORDER BY invoice_month`,
    [card.id],
  );
  // A partially paid (or overpaid) bill carries the difference into the next one ("saldo anterior").
  // The bill that passed its balance on counts as settled (paid_cents covers the moved part).
  let carry = 0;
  return rows.map((r, idx) => {
    const carried = carry;
    const total = r.total + carried;
    const hasNext = idx < rows.length - 1;
    carry = hasNext && r.paid !== 0 ? total + r.paid : 0;
    return {
      card_id: card.id,
      month: r.month,
      total_cents: total,
      carried_cents: carried,
      paid_cents: r.paid - carry,
      moved_cents: -carry,
      closing_date: invoiceClosingDate(r.month, { closingDay: card.closing_day, dueDay: card.due_day }),
      due_date: invoiceDueDate(r.month, { closingDay: card.closing_day, dueDay: card.due_day }),
    };
  });
}

export async function cardSummaries(today = todayIso()): Promise<CardSummary[]> {
  return Promise.all((await listCards()).map((card) => cardSummary(card, today)));
}

/** Current bill and available limit of one card. `invoices` skips reading the bills again when the caller has them. */
export async function cardSummary(card: Card, today = todayIso(), invoices?: Invoice[]): Promise<CardSummary> {
  const bills = invoices ?? (await cardInvoices(card));
  const current = invoiceMonthFor(today, { closingDay: card.closing_day, dueDay: card.due_day });
  // The oldest invoice still owing counts as "current" (e.g. closed but unpaid).
  const owing = bills.filter((i) => i.month <= current && -i.total_cents - i.paid_cents > 0);
  const shown = owing[0]?.month ?? current;
  const inv = bills.find((i) => i.month === shown);
  // Limit in use: what is still owed up to the current bill plus future installments (future fixed expenses don't hold limit).
  const q = await getQ();
  const future = await q.get<{ total: number }>(
    `SELECT coalesce(-sum(amount_cents), 0) AS total FROM transactions
     WHERE card_id = ? AND invoice_month > ? AND type <> 'invoice_payment' AND coalesce(series_kind, '') <> 'fixed'`,
    [card.id, current],
  );
  const used = bills.filter((i) => i.month <= current).reduce((sum, i) => sum + Math.max(0, -i.total_cents - i.paid_cents), 0) + (future?.total ?? 0);
  return {
    ...card,
    current_invoice: shown,
    current_total_cents: inv?.total_cents ?? 0,
    current_paid_cents: inv?.paid_cents ?? 0,
    available_cents: card.limit_cents - used,
  };
}

export async function listCategories(options: { includeArchived?: boolean } = {}): Promise<Category[]> {
  const q = await getQ();
  return q.all<Category>(
    `SELECT id, name, kind, color, icon, parent_id, archived, system_key FROM categories ${options.includeArchived ? "" : "WHERE archived = 0"}
     ORDER BY kind, name COLLATE NOCASE`,
  );
}

export async function listTags(): Promise<Tag[]> {
  const q = await getQ();
  return q.all<Tag>("SELECT g.id, g.name, (SELECT count(*) FROM transaction_tags tt WHERE tt.tag_id = g.id) AS usage FROM tags g ORDER BY g.name COLLATE NOCASE");
}

export type TxFilters = {
  start: IsoDate;
  end: IsoDate;
  accounts?: number[];
  cards?: number[];
  types?: ("expense" | "income" | "transfer")[];
  categories?: number[];
  tags?: number[];
  search?: string;
};

/** Lançamentos of a period (by the date of each occurrence), newest first. */
export async function listTransactions(f: TxFilters): Promise<Transaction[]> {
  const q = await getQ();
  const where = ["t.date BETWEEN ? AND ?"];
  const args: (string | number)[] = [f.start, f.end];
  const origin: string[] = [];
  if (f.accounts?.length) {
    origin.push(`t.account_id IN (${f.accounts.map(() => "?").join(",")}) OR t.to_account_id IN (${f.accounts.map(() => "?").join(",")})`);
    args.push(...f.accounts, ...f.accounts);
  }
  if (f.cards?.length) {
    origin.push(`(t.card_id IN (${f.cards.map(() => "?").join(",")}) AND t.type <> 'invoice_payment')`);
    args.push(...f.cards);
  }
  if (origin.length) where.push(`(${origin.join(" OR ")})`);
  if (f.types?.length) {
    const parts = f.types.map((type) =>
      type === "transfer" ? "t.type = 'transfer'" : type === "income" ? "(t.type = 'income' OR (t.type = 'adjustment' AND t.amount_cents > 0))" : "(t.type IN ('expense','invoice_payment') OR (t.type = 'adjustment' AND t.amount_cents < 0))",
    );
    where.push(`(${parts.join(" OR ")})`);
  }
  if (f.categories?.length) {
    where.push(`(t.category_id IN (${f.categories.map(() => "?").join(",")}) OR t.category_id IN (SELECT id FROM categories WHERE parent_id IN (${f.categories.map(() => "?").join(",")})))`);
    args.push(...f.categories, ...f.categories);
  }
  if (f.tags?.length) {
    where.push(`EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id AND tt.tag_id IN (${f.tags.map(() => "?").join(",")}))`);
    args.push(...f.tags);
  }
  if (f.search?.trim()) {
    where.push("(t.description LIKE ? OR t.notes LIKE ?)");
    const like = `%${f.search.trim()}%`;
    args.push(like, like);
  }
  return withAttachmentCounts(q, await q.all<Transaction>(`SELECT ${TX_COLUMNS} FROM transactions t WHERE ${where.join(" AND ")} ORDER BY t.date DESC, t.id DESC`, args));
}

export async function getTransaction(id: number): Promise<Transaction | undefined> {
  const q = await getQ();
  return q.get<Transaction>(`SELECT ${TX_COLUMNS} FROM transactions t WHERE t.id = ?`, [id]);
}

export async function invoiceItems(cardId: number, month: YearMonth): Promise<Transaction[]> {
  const q = await getQ();
  return withAttachmentCounts(q, await q.all<Transaction>(`SELECT ${TX_COLUMNS} FROM transactions t WHERE t.card_id = ? AND t.invoice_month = ? ORDER BY t.type = 'invoice_payment', t.date DESC, t.id DESC`, [cardId, month]));
}

/**
 * Month totals as the dashboard shows them (cash basis): incomes and expenses on accounts, plus each card bill
 * due in the month (what was paid, or the open total while unpaid). Transfers and balance adjustments are left out.
 */
export async function monthTotals(month: YearMonth): Promise<{ income: number; expense: number }> {
  const q = await getQ();
  const start = firstDay(month);
  const end = lastDay(month);
  const acc = await q.get<{ income: number; expense: number }>(
    `SELECT coalesce(sum(CASE WHEN type = 'income' THEN amount_cents END), 0) AS income,
            coalesce(sum(CASE WHEN type = 'expense' THEN amount_cents END), 0) AS expense
     FROM transactions WHERE account_id IS NOT NULL AND card_id IS NULL AND date BETWEEN ? AND ?`,
    [start, end],
  );
  const bills = await q.all<{ total: number; paid: number }>(
    `SELECT coalesce(sum(CASE WHEN type <> 'invoice_payment' THEN amount_cents END), 0) AS total,
            coalesce(-sum(CASE WHEN type = 'invoice_payment' THEN amount_cents END), 0) AS paid
     FROM transactions WHERE card_id IS NOT NULL AND invoice_month = ? GROUP BY card_id`,
    [month],
  );
  const billsExpense = bills.reduce((sum, b) => sum + (b.paid > 0 ? b.paid : Math.max(0, -b.total)), 0);
  return { income: acc?.income ?? 0, expense: (acc?.expense ?? 0) - billsExpense };
}

export type Bill = { kind: "transaction" | "invoice"; id: string; description: string; date: IsoDate; amount_cents: number; category_id: number | null; card_id: number | null; transaction_id: number | null; overdue: boolean; /** The lançamento, for its details drawer; null for a card bill. */ transaction: Transaction | null };

/**
 * Unpaid account expenses (or incomes) and card bills still owing, oldest first: everything overdue plus what is due in the
 * next `horizonMonths` (same day, three months ahead, "Próximos vencimentos").
 */
export async function pendingItems(kind: "expense" | "income", today = todayIso(), horizonMonths = 3): Promise<Bill[]> {
  const q = await getQ();
  const until = addMonthsToDate(today, horizonMonths);
  const rows = await q.all<Transaction>(
    `SELECT ${TX_COLUMNS} FROM transactions t WHERE t.paid = 0 AND t.card_id IS NULL AND t.type = ? AND t.date <= ? ORDER BY t.date, t.id`,
    [kind, until],
  );
  const items: Bill[] = rows.map((t) => ({
    kind: "transaction",
    id: `t${t.id}`,
    description: t.description,
    date: t.date,
    amount_cents: t.amount_cents,
    category_id: t.category_id,
    card_id: null,
    transaction_id: t.id,
    overdue: t.date < today,
    transaction: t,
  }));
  if (kind === "expense") {
    for (const card of await listCards()) {
      for (const inv of await cardInvoices(card)) {
        const owed = -inv.total_cents - inv.paid_cents;
        if (owed <= 0 || inv.due_date > until) continue;
        items.push({ kind: "invoice", id: `i${card.id}-${inv.month}`, description: `Fatura ${card.name.trim()}`, date: inv.due_date, amount_cents: -owed, category_id: null, card_id: card.id, transaction_id: null, overdue: inv.due_date < today, transaction: null });
      }
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

export type DateBasis = "installment" | "purchase" | "invoice";

export type CategoryTotal = { category_id: number | null; total_cents: number; count: number };

/**
 * Totals by category in a period. For card items the date can be the installment date, the purchase date or the
 * invoice due date (Relatórios' "data da parcela / da compra / da fatura"). Transfers, adjustments and bill payments are left out.
 */
export async function categoryTotals(args: { start: IsoDate; end: IsoDate; kind: "expense" | "income"; basis: DateBasis; accounts?: number[]; cards?: number[]; tags?: number[] }): Promise<CategoryTotal[]> {
  const q = await getQ();
  const cards = await listCards({ includeArchived: true });
  const dueCase = cards.length ? `CASE t.card_id ${cards.map((c) => `WHEN ${c.id} THEN printf('%s-%02d', t.invoice_month, min(${c.due_day}, CAST(strftime('%d', date(t.invoice_month || '-01', '+1 month', '-1 day')) AS INTEGER)))`).join(" ")} END` : "NULL";
  const dateExpr = args.basis === "purchase" ? "CASE WHEN t.card_id IS NOT NULL THEN t.purchase_date ELSE t.date END" : args.basis === "invoice" ? `CASE WHEN t.card_id IS NOT NULL THEN ${dueCase} ELSE t.date END` : "t.date";
  const where = [`${dateExpr} BETWEEN ? AND ?`, "t.type = ?"];
  const params: (string | number)[] = [args.start, args.end, args.kind];
  const origin: string[] = [];
  if (args.accounts?.length) {
    origin.push(`t.account_id IN (${marks(args.accounts)})`);
    params.push(...args.accounts);
  }
  if (args.cards?.length) {
    origin.push(`t.card_id IN (${marks(args.cards)})`);
    params.push(...args.cards);
  }
  if (origin.length) where.push(`(${origin.join(" OR ")})`);
  if (args.tags?.length) {
    where.push(`EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id AND tt.tag_id IN (${marks(args.tags)}))`);
    params.push(...args.tags);
  }
  return q.all<CategoryTotal>(
    `SELECT t.category_id, sum(t.amount_cents) AS total_cents, count(*) AS count FROM transactions t WHERE ${where.join(" AND ")} GROUP BY t.category_id ORDER BY total_cents`,
    params,
  );
}

/** Report rows (for drilling into one category). */
export async function reportTransactions(args: { start: IsoDate; end: IsoDate; kind: "expense" | "income"; basis: DateBasis; categoryIds?: (number | null)[] }): Promise<Transaction[]> {
  const q = await getQ();
  const cards = await listCards({ includeArchived: true });
  const dueCase = cards.length ? `CASE t.card_id ${cards.map((c) => `WHEN ${c.id} THEN printf('%s-%02d', t.invoice_month, min(${c.due_day}, CAST(strftime('%d', date(t.invoice_month || '-01', '+1 month', '-1 day')) AS INTEGER)))`).join(" ")} END` : "NULL";
  const dateExpr = args.basis === "purchase" ? "CASE WHEN t.card_id IS NOT NULL THEN t.purchase_date ELSE t.date END" : args.basis === "invoice" ? `CASE WHEN t.card_id IS NOT NULL THEN ${dueCase} ELSE t.date END` : "t.date";
  const ids = (args.categoryIds ?? []).filter((c): c is number => c !== null);
  const cat = args.categoryIds ? [ids.length ? `t.category_id IN (${marks(ids)})` : null, args.categoryIds.includes(null) ? "t.category_id IS NULL" : null].filter(Boolean).join(" OR ") : "1";
  return q.all<Transaction>(
    `SELECT ${TX_COLUMNS} FROM transactions t WHERE ${dateExpr} BETWEEN ? AND ? AND t.type = ? AND (${cat || "0"}) ORDER BY t.date DESC, t.id DESC`,
    [args.start, args.end, args.kind, ...(args.categoryIds ? ids : [])],
  );
}

/** Income vs expense per month (by occurrence date, card items by invoice month), for the evolution chart. */
export async function monthlyFlow(from: YearMonth, to: YearMonth): Promise<{ month: YearMonth; income: number; expense: number }[]> {
  const out: { month: YearMonth; income: number; expense: number }[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) {
    const t = await monthTotals(m);
    out.push({ month: m, ...t });
  }
  return out;
}

export async function getSetting(key: string): Promise<string | null> {
  const q = await getQ();
  return (await q.get<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]))?.value ?? null;
}

/** How many lançamentos use each category (to warn before deleting). */
export async function categoryUsage(): Promise<Record<number, number>> {
  const q = await getQ();
  const rows = await q.all<{ category_id: number; n: number }>("SELECT category_id, count(*) AS n FROM transactions WHERE category_id IS NOT NULL GROUP BY category_id");
  return Object.fromEntries(rows.map((r) => [r.category_id, r.n]));
}

export type AgendaItem = { id: string; kind: "transaction" | "invoice"; description: string; date: IsoDate; amount_cents: number; paid: boolean; category_id: number | null; card_id: number | null; transaction: Transaction | null; owed_cents: number };

/** Everything due in a month: account expenses/incomes (paid or not) and card bills by due date (Agenda). */
export async function agenda(month: YearMonth): Promise<AgendaItem[]> {
  const q = await getQ();
  const rows = await q.all<Transaction>(
    `SELECT ${TX_COLUMNS} FROM transactions t WHERE t.card_id IS NULL AND t.type IN ('expense', 'income') AND t.date BETWEEN ? AND ? ORDER BY t.date, t.id`,
    [firstDay(month), lastDay(month)],
  );
  const items: AgendaItem[] = rows.map((t) => ({ id: `t${t.id}`, kind: "transaction", description: t.description, date: t.date, amount_cents: t.amount_cents, paid: Boolean(t.paid), category_id: t.category_id, card_id: null, transaction: t, owed_cents: 0 }));
  for (const card of await listCards({ includeArchived: true })) {
    for (const inv of await cardInvoices(card)) {
      if (inv.month !== month || inv.total_cents === 0) continue;
      const owed = -inv.total_cents - inv.paid_cents;
      items.push({ id: `i${card.id}-${inv.month}`, kind: "invoice", description: `Fatura ${card.name.trim()}`, date: inv.due_date, amount_cents: inv.total_cents, paid: owed <= 0, category_id: null, card_id: card.id, transaction: null, owed_cents: Math.max(0, owed) });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
