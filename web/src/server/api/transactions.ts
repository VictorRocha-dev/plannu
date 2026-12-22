import "server-only";
import type { IsoDate, YearMonth } from "@/domain/dates";
import type { InstallmentValue } from "@/domain/installments";
import type { Periodicity } from "@/domain/schedule";
import type { Transaction } from "@/domain/types";
import { ApiError, apiFetch } from "../api-client";
import { flag, query, segment } from "./http";
import type { Schemas, WithApiIds } from "./types";

// Lançamentos from the Spring API, in the shape the screens already use (snake_case, lowercase enums, 0/1 flags, string ids).
// Installment and recurring scopes, transfers and the budget place are the API's rules; this file only translates.

type TransactionPayload = Schemas["TransactionResponse"];
type Repeat = Schemas["RepeatRequest"];

/** A row of the overview reports (ReportRowResponse in reports/internal/dto): not in the generated contract yet. */
type ReportRowPayload = {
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

export type Origin = { type: "account"; id: string } | { type: "card"; id: string };
export type Scope = "one" | "future" | "all";
/** Where an expense counts in the budget: "free", the id of a budget part, or null for no part. */
export type BudgetPlace = string | null;

export type TransactionInput = {
  kind: "expense" | "income" | "transfer";
  description: string;
  /** Always positive; the sign comes from `kind`. For installments, `repeat.value` says what it is. */
  amount_cents: number;
  date: IsoDate;
  paid: boolean;
  origin: Origin;
  /** Transfers only. */
  to_account_id?: string | null;
  category_id: string | null;
  notes?: string | null;
  tag_ids?: string[];
  /** Tags typed in the form: an existing one is reused, the others are created. */
  new_tags?: string[];
  /** Card only: bill of the first occurrence, when it is not the one of the date. */
  invoice_month?: YearMonth;
  /** Expenses only. In a series, every occurrence. */
  budget?: BudgetPlace;
  repeat?:
    | { mode: "none" }
    | { mode: "fixed"; periodicity: Periodicity }
    | { mode: "installment"; count: number; periodicity: Periodicity; /** `amount_cents` is the total (default) or each installment. */ value?: InstallmentValue };
};

export type TransactionPatch = {
  description?: string;
  /** Positive; per occurrence. */
  amount_cents?: number;
  date?: IsoDate;
  paid?: boolean;
  origin?: Origin;
  to_account_id?: string | null;
  category_id?: string | null;
  notes?: string | null;
  tag_ids?: string[];
  new_tags?: string[];
  invoice_month?: YearMonth;
  /** Expenses only. */
  budget?: BudgetPlace;
};

/** Bulk actions of the "Selecionar" mode. */
export type BulkOp = "paid" | "unpaid" | "delete" | { category_id: string | null } | { budget: BudgetPlace };

export type TransactionDetails = {
  transaction: WithApiIds<Transaction>;
  /** How often the series repeats (null outside a series). */
  periodicity: Periodicity | null;
  previous_id: string | null;
  next_id: string | null;
};

export type TxFilters = {
  start: IsoDate;
  end: IsoDate;
  accounts?: string[];
  cards?: string[];
  types?: ("expense" | "income" | "transfer")[];
  categories?: string[];
  tags?: string[];
  search?: string;
};

const lower = <T extends string>(value: string) => value.toLowerCase() as T;
const upper = (value: string) => value.toUpperCase();

/** The API's TransactionResponse as the screens' Transaction. */
export function toTransaction(t: TransactionPayload): WithApiIds<Transaction> {
  return {
    id: t.id,
    type: lower(t.type),
    description: t.description,
    amount_cents: t.amountCents,
    date: t.date,
    purchase_date: t.purchaseDate,
    paid: flag(t.paid),
    account_id: t.accountId,
    to_account_id: t.toAccountId,
    card_id: t.cardId,
    invoice_month: t.invoiceMonth,
    category_id: t.categoryId,
    notes: t.notes,
    series_id: t.seriesId,
    series_kind: t.seriesKind ? lower<NonNullable<Transaction["series_kind"]>>(t.seriesKind) : null,
    installment_number: t.installmentNumber,
    installment_total: t.installmentTotal,
    // The screens read the tags as a comma separated string.
    tag_ids: t.tagIds.length ? t.tagIds.join(",") : null,
    budget_rule: t.budget === null ? null : t.budget === "free" ? "free" : "part",
    budget_part_id: t.budget === null || t.budget === "free" ? null : t.budget,
    attachment_count: t.attachmentCount,
  };
}

const notFound = (error: unknown) => {
  if (error instanceof ApiError && error.status === 404) return undefined;
  throw error;
};

/** Lançamentos of a period (by the date of each occurrence), newest first. */
export async function listTransactions(f: TxFilters): Promise<WithApiIds<Transaction>[]> {
  const search = f.search?.trim();
  const { items } = await apiFetch<{ items: TransactionPayload[] }>(
    `/transactions${query({
      start: f.start,
      end: f.end,
      accountIds: f.accounts?.length ? f.accounts : undefined,
      cardIds: f.cards?.length ? f.cards : undefined,
      kinds: f.types?.length ? f.types.map(upper) : undefined,
      categoryIds: f.categories?.length ? f.categories : undefined,
      tagIds: f.tags?.length ? f.tags : undefined,
      search: search || undefined,
    })}`,
  );
  return items.map(toTransaction);
}

export async function getTransaction(id: string): Promise<WithApiIds<Transaction> | undefined> {
  const row = await apiFetch<{ transaction: TransactionPayload }>(`/transactions/${segment(id)}`).catch(notFound);
  return row && toTransaction(row.transaction);
}

/** One lançamento with its place in its series, for the drawer's pager; null when it no longer exists. */
export async function transactionDetails(id: string): Promise<TransactionDetails | null> {
  const row = await apiFetch<{ transaction: TransactionPayload; previousId: string | null; nextId: string | null }>(`/transactions/${segment(id)}`).catch(notFound);
  if (!row) return null;
  return { transaction: toTransaction(row.transaction), periodicity: row.transaction.periodicity ? lower<Periodicity>(row.transaction.periodicity) : null, previous_id: row.previousId, next_id: row.nextId };
}

/**
 * The full rows behind some ids the API only listed (a report row, a pending bill), found in one read of their period.
 * Rows it does not find are left out.
 */
export async function transactionsById(ids: string[], range: { start: IsoDate; end: IsoDate }, filters: Omit<TxFilters, "start" | "end"> = {}): Promise<Map<string, WithApiIds<Transaction>>> {
  if (!ids.length) return new Map();
  const wanted = new Set(ids);
  const rows = await listTransactions({ ...filters, ...range });
  return new Map(rows.filter((t) => wanted.has(t.id)).map((t) => [t.id, t]));
}

/**
 * The month's expenses in some categories (`null` stands for "Sem categoria"), card purchases by purchase date: the sheet
 * behind a slice of "Maiores gastos". The report answers slim rows; the full lançamentos come from one read of their period.
 */
export async function categoryExpenses(month: YearMonth, ids: (string | null)[]): Promise<WithApiIds<Transaction>[]> {
  const categories = ids.filter((id): id is string => id !== null);
  const rows = await apiFetch<ReportRowPayload[]>(`/reports/overview/category-expenses${query({ month, categoryIds: categories.length ? categories : undefined, uncategorized: ids.includes(null) ? true : undefined })}`);
  if (!rows.length) return [];
  const dates = rows.map((r) => r.date).sort();
  // With "Sem categoria" in the family the period is read whole: the list cannot filter by "no category".
  const full = await transactionsById(
    rows.map((r) => r.id),
    { start: dates[0], end: dates[dates.length - 1] },
    { types: ["expense"], categories: ids.includes(null) ? undefined : categories },
  );
  return rows.map(
    (r) =>
      full.get(r.id) ?? {
        id: r.id,
        type: "expense",
        description: r.description,
        amount_cents: r.amountCents,
        date: r.date,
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
      },
  );
}

/** Copies one lançamento (same date, value, bill and tags) outside any series. Returns the new id. */
export async function duplicateTransaction(id: string): Promise<string> {
  const copy = await apiFetch<TransactionPayload>(`/transactions/${segment(id)}/duplicates`, { method: "POST" });
  return copy.id;
}

export type InvoicePaymentPatch = { account_id: string; amount_cents: number; date: IsoDate };

/** Edits a bill payment. It stays on its card and bill. */
export async function updateInvoicePayment(id: string, patch: InvoicePaymentPatch): Promise<void> {
  await apiFetch(`/transactions/${segment(id)}/invoice-payment`, {
    method: "PUT",
    json: { accountId: patch.account_id, amountCents: patch.amount_cents, date: patch.date } satisfies Partial<Schemas["InvoicePaymentRequest"]>,
  });
}

function repeatOf(repeat: NonNullable<TransactionInput["repeat"]>): Repeat {
  if (repeat.mode === "none") return { mode: "NONE" };
  const periodicity = upper(repeat.periodicity) as Repeat["periodicity"];
  if (repeat.mode === "fixed") return { mode: "FIXED", periodicity };
  return { mode: "INSTALLMENT", periodicity, count: repeat.count, ...(repeat.value ? { value: upper(repeat.value) as Repeat["value"] } : {}) };
}

/** Creates a lançamento (and its installments or fixed occurrences). Returns the ids created. */
export async function createTransaction(input: TransactionInput): Promise<string[]> {
  const created = await apiFetch<TransactionPayload[]>("/transactions", {
    method: "POST",
    json: {
      kind: upper(input.kind) as Schemas["CreateTransactionRequest"]["kind"],
      description: input.description,
      amountCents: input.amount_cents,
      date: input.date,
      paid: input.paid,
      ...(input.origin.type === "account" ? { accountId: input.origin.id } : { cardId: input.origin.id }),
      toAccountId: input.to_account_id,
      categoryId: input.category_id,
      budget: input.budget,
      notes: input.notes ?? undefined,
      tagIds: input.tag_ids,
      newTags: input.new_tags,
      invoiceMonth: input.invoice_month,
      repeat: input.repeat && repeatOf(input.repeat),
    } satisfies Partial<Schemas["CreateTransactionRequest"]>,
  });
  return created.map((t) => t.id);
}

/** Edits a lançamento; `scope` says whether the rest of its series follows. Returns how many rows changed. */
export async function updateTransaction(id: string, patch: TransactionPatch, scope: Scope = "one"): Promise<number> {
  const changed = await apiFetch<TransactionPayload[]>(`/transactions/${segment(id)}${query({ scope: upper(scope) })}`, {
    method: "PATCH",
    // `undefined` leaves a field alone; an explicit null clears category, destination, notes and budget place.
    json: {
      description: patch.description,
      amountCents: patch.amount_cents,
      date: patch.date,
      paid: patch.paid,
      ...(patch.origin ? (patch.origin.type === "account" ? { accountId: patch.origin.id } : { cardId: patch.origin.id }) : {}),
      toAccountId: patch.to_account_id,
      categoryId: patch.category_id,
      notes: patch.notes,
      budget: patch.budget,
      tagIds: patch.tag_ids,
      newTags: patch.new_tags,
      invoiceMonth: patch.invoice_month,
    } satisfies Partial<Schemas["TransactionPatchRequest"]>,
  });
  return changed.length;
}

/** Removes a lançamento, and the rest of its series by `scope`. */
export async function deleteTransaction(id: string, scope: Scope = "one"): Promise<void> {
  await apiFetch(`/transactions/${segment(id)}${query({ scope: upper(scope) })}`, { method: "DELETE" });
}

export async function setPaid(id: string, paid: boolean): Promise<void> {
  await apiFetch(`/transactions/${segment(id)}/paid`, { method: "PATCH", json: { paid } satisfies Partial<Schemas["PaidRequest"]> });
}

/** "Ajuste de saldo": the API posts the difference between the informed balance and the current one. Answers that difference (0 when it already matched). */
export async function adjustBalance(args: { account_id: string; target_cents: number; date: IsoDate; description?: string }): Promise<number> {
  const result = await apiFetch<{ deltaCents: number }>("/transactions/adjustments", {
    method: "POST",
    json: { accountId: args.account_id, targetCents: args.target_cents, date: args.date, description: args.description?.trim() || undefined } satisfies Partial<Schemas["AdjustmentRequest"]>,
  });
  return result.deltaCents;
}

/** An action on many lançamentos at once. Answers how many were processed. */
export async function bulkTransactions(ids: string[], op: BulkOp): Promise<number> {
  const body: Partial<Schemas["BulkRequest"]> =
    op === "paid" ? { ids, operation: "PAID" } : op === "unpaid" ? { ids, operation: "UNPAID" } : op === "delete" ? { ids, operation: "DELETE" } : "category_id" in op ? { ids, operation: "SET_CATEGORY", categoryId: op.category_id } : { ids, operation: "SET_BUDGET", budget: op.budget };
  return (await apiFetch<{ processed: number }>("/transactions/bulk", { method: "POST", json: body })).processed;
}
