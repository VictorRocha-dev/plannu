import "server-only";
import { firstDay, lastDay, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import { invoiceMonthFor } from "@/domain/invoice";
import type { Card, CardSummary, Invoice, Transaction } from "@/domain/types";
import { apiFetch } from "../api-client";
import { toCard } from "./accounts";
import { query, segment } from "./http";
import { listTransactions, toTransaction, transactionsById } from "./transactions";
import type { Schemas, WithApiIds } from "./types";

// Card bills, the "A pagar" list and the agenda's money from the Spring API, in the shape the screens already use.

type TransactionPayload = Schemas["TransactionResponse"];

/** InvoiceResponse in ledger/internal/dto: not in the generated contract yet. */
type InvoicePayload = {
  cardId: string;
  month: string;
  totalCents: number;
  carriedCents: number;
  paidCents: number;
  movedCents: number;
  closingDate: string;
  dueDate: string;
  status: "OPEN" | "CLOSED" | "PAID" | "OVERDUE" | "FUTURE";
};

/** CardSummaryResponse in ledger/internal/dto: not in the generated contract yet. */
type CardSummaryPayload = {
  id: string;
  name: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  currentInvoice: string;
  currentTotalCents: number;
  currentPaidCents: number;
  availableCents: number;
};

/** PendingBillResponse in reports/internal/dto: not in the generated contract yet. */
type PendingBillPayload = {
  kind: "TRANSACTION" | "INVOICE";
  id: string;
  description: string;
  date: string;
  amountCents: number;
  categoryId: string | null;
  cardId: string | null;
  transactionId: string | null;
  overdue: boolean;
};

type CardPayload = Schemas["CardResponse"];

const toInvoice = (i: InvoicePayload): WithApiIds<Invoice> => ({
  card_id: i.cardId,
  month: i.month,
  total_cents: i.totalCents,
  carried_cents: i.carriedCents,
  paid_cents: i.paidCents,
  moved_cents: i.movedCents,
  closing_date: i.closingDate,
  due_date: i.dueDate,
});

/** Invoice totals for a card: purchases (negative) and what was paid, per due month. The API carries the balances between bills. */
export async function cardInvoices(card: { id: string }): Promise<WithApiIds<Invoice>[]> {
  return (await apiFetch<InvoicePayload[]>(`/cards/${segment(String(card.id))}/invoices`)).map(toInvoice);
}

/** The items of one bill: purchases newest first, bill payments last. */
export async function invoiceItems(cardId: string, month: YearMonth): Promise<WithApiIds<Transaction>[]> {
  return (await apiFetch<TransactionPayload[]>(`/cards/${segment(cardId)}/invoices/${segment(month)}/transactions`)).map(toTransaction);
}

const toSummary = (card: WithApiIds<Card>, s: CardSummaryPayload): WithApiIds<CardSummary> => ({
  ...card,
  current_invoice: s.currentInvoice,
  current_total_cents: s.currentTotalCents,
  current_paid_cents: s.currentPaidCents,
  available_cents: s.availableCents,
});

/** Current bill and available limit of every active card. `today` is the API's own (its clock decides the current bill). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept so the call sites do not change
export async function cardSummaries(_today: IsoDate = todayIso()): Promise<WithApiIds<CardSummary>[]> {
  // The summary has no institution, color, payment account or position: the cards come in the same round of reads.
  const [cards, summaries] = await Promise.all([apiFetch<CardPayload[]>("/cards"), apiFetch<CardSummaryPayload[]>("/cards/summaries")]);
  const byId = new Map(cards.map((c) => [c.id, toCard(c)]));
  return summaries.map((s) => {
    const card = byId.get(s.id) ?? { id: s.id, name: s.name, institution: null, color: null, limit_cents: s.limitCents, closing_day: s.closingDay, due_day: s.dueDay, payment_account_id: null, archived: 0 as const, position: 0 };
    return toSummary(card, s);
  });
}

/**
 * Current bill and available limit of one card. The API summarizes the active cards only: an archived one gets its current
 * bill and what it still owes from `invoices` (read here when the caller has none), without the installments still to come.
 */
export async function cardSummary(card: WithApiIds<Card>, today: IsoDate = todayIso(), invoices?: WithApiIds<Invoice>[]): Promise<WithApiIds<CardSummary>> {
  const found = (await apiFetch<CardSummaryPayload[]>("/cards/summaries")).find((s) => s.id === card.id);
  if (found) return toSummary(card, found);
  const bills = invoices ?? (await cardInvoices(card));
  const current = invoiceMonthFor(today, { closingDay: card.closing_day, dueDay: card.due_day });
  const owing = bills.filter((i) => i.month <= current && -i.total_cents - i.paid_cents > 0);
  const shown = bills.find((i) => i.month === (owing[0]?.month ?? current));
  const used = owing.reduce((sum, i) => sum + (-i.total_cents - i.paid_cents), 0);
  return { ...card, current_invoice: owing[0]?.month ?? current, current_total_cents: shown?.total_cents ?? 0, current_paid_cents: shown?.paid_cents ?? 0, available_cents: card.limit_cents - used };
}

/** Pays (part of) a card bill from an account: an "invoice_payment" row on both. */
export async function payInvoice(args: { card_id: string; month: YearMonth; account_id: string; amount_cents: number; date: IsoDate }): Promise<void> {
  await apiFetch(`/cards/${segment(args.card_id)}/invoices/${segment(args.month)}/payments`, {
    method: "POST",
    json: { accountId: args.account_id, amountCents: args.amount_cents, date: args.date } satisfies Partial<Schemas["InvoicePaymentRequest"]>,
  });
}

export type Bill = {
  kind: "transaction" | "invoice";
  id: string;
  description: string;
  date: IsoDate;
  amount_cents: number;
  category_id: string | null;
  card_id: string | null;
  transaction_id: string | null;
  overdue: boolean;
  /** The lançamento, for its details drawer; null for a card bill. */
  transaction: WithApiIds<Transaction> | null;
};

/**
 * Unpaid account expenses (or incomes) and card bills still owing, oldest first: everything overdue plus what is due in the
 * next three months ("Próximos vencimentos"). The API fixes the horizon at three months from its own today, so `today` and
 * `horizonMonths` are kept only for the signature.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept so the call sites do not change
export async function pendingItems(kind: "expense" | "income", _today: IsoDate = todayIso(), _horizonMonths = 3): Promise<Bill[]> {
  const rows = await apiFetch<PendingBillPayload[]>(`/reports/overview/pending${query({ kind: kind.toUpperCase() })}`);
  // The drawer opens from the full lançamento, which the pending list only points at: one read of their span brings them.
  const withTransaction = rows.filter((r) => r.transactionId);
  const dates = withTransaction.map((r) => r.date).sort();
  const full = withTransaction.length ? await transactionsById(withTransaction.map((r) => r.transactionId!), { start: dates[0], end: dates[dates.length - 1] }, { types: [kind] }) : new Map<string, WithApiIds<Transaction>>();
  return rows.map((r) => ({
    kind: r.kind === "INVOICE" ? "invoice" : "transaction",
    id: r.id,
    description: r.description,
    date: r.date,
    amount_cents: r.amountCents,
    category_id: r.categoryId,
    card_id: r.cardId,
    transaction_id: r.transactionId,
    overdue: r.overdue,
    transaction: (r.transactionId && full.get(r.transactionId)) || null,
  }));
}

export type AgendaItem = {
  id: string;
  kind: "transaction" | "invoice";
  description: string;
  date: IsoDate;
  amount_cents: number;
  paid: boolean;
  category_id: string | null;
  card_id: string | null;
  transaction: WithApiIds<Transaction> | null;
  owed_cents: number;
};

/** Everything due in a month: account expenses/incomes (paid or not) and card bills by due date (Agenda). */
export async function agenda(month: YearMonth): Promise<AgendaItem[]> {
  const [rows, cards] = await Promise.all([listTransactions({ start: firstDay(month), end: lastDay(month), types: ["expense", "income"] }), apiFetch<CardPayload[]>(`/cards${query({ includeArchived: true })}`)]);
  // The list also has card purchases (they are in their bill, below) and answers newest first.
  const items: AgendaItem[] = rows
    .filter((t) => t.card_id === null)
    .reverse()
    .map((t) => ({ id: `t${t.id}`, kind: "transaction", description: t.description, date: t.date, amount_cents: t.amount_cents, paid: Boolean(t.paid), category_id: t.category_id, card_id: null, transaction: t, owed_cents: 0 }));
  const bills = await Promise.all(cards.map(async (card) => ({ card, invoices: await cardInvoices(card) })));
  for (const { card, invoices } of bills) {
    for (const inv of invoices) {
      if (inv.month !== month || inv.total_cents === 0) continue;
      const owed = -inv.total_cents - inv.paid_cents;
      items.push({ id: `i${card.id}-${inv.month}`, kind: "invoice", description: `Fatura ${card.name.trim()}`, date: inv.due_date, amount_cents: inv.total_cents, paid: owed <= 0, category_id: null, card_id: card.id, transaction: null, owed_cents: Math.max(0, owed) });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
