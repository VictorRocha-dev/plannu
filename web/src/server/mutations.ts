// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { randomUUID } from "node:crypto";
import { addMonths, parseYm, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import type { BudgetPlace } from "@/domain/budget";
import { invoiceMonthFor } from "@/domain/invoice";
import { installmentAmounts, type InstallmentValue } from "@/domain/installments";
import { fixedHorizon, occurrenceDate, type Periodicity } from "@/domain/schedule";
import type { Q } from "./sql";

// Write side, as plain functions over a query helper so tests can run them on an in-memory database.

export type Origin = { type: "account"; id: number } | { type: "card"; id: number };

export type TransactionInput = {
  kind: "expense" | "income" | "transfer";
  description: string;
  /** Always positive; the sign comes from `kind`. For installments, `repeat.value` says what it is. */
  amount_cents: number;
  date: IsoDate;
  paid: boolean;
  origin: Origin;
  /** Transfers only. */
  to_account_id?: number | null;
  category_id: number | null;
  notes?: string | null;
  tag_ids?: number[];
  /** Tags typed in the form: an existing one is reused, the others are created. */
  new_tags?: string[];
  /** Card only: bill of the first occurrence, when it is not the one of the date. The next ones follow it. */
  invoice_month?: YearMonth;
  /** Expenses only: where it counts in the budget. In a series, every occurrence. */
  budget?: BudgetPlace;
  repeat?:
    | { mode: "none" }
    | { mode: "fixed"; periodicity: Periodicity }
    | { mode: "installment"; count: number; periodicity: Periodicity; /** `amount_cents` is the total (default) or each installment. */ value?: InstallmentValue };
};

export class InputError extends Error {}

/** Columns of the place of an expense in the budget. */
async function budgetColumns(q: Q, place: BudgetPlace): Promise<[rule: string | null, part: number | null]> {
  if (place === null) return [null, null];
  if (place === "free") return ["free", null];
  if (!(await q.get("SELECT 1 FROM budget_parts WHERE id = ?", [place]))) throw new InputError("Parte do orçamento não encontrada.");
  return ["part", place];
}

async function cardCycle(q: Q, cardId: number) {
  const card = await q.get<{ closing_day: number; due_day: number }>("SELECT closing_day, due_day FROM cards WHERE id = ?", [cardId]);
  if (!card) throw new InputError("Cartão não encontrado.");
  return { closingDay: card.closing_day, dueDay: card.due_day };
}

async function setTags(q: Q, transactionId: number, tagIds: number[]) {
  await q.run("DELETE FROM transaction_tags WHERE transaction_id = ?", [transactionId]);
  for (const tag of tagIds) await q.run("INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)", [transactionId, tag]);
}

/** The given tags plus the typed names, creating the ones that do not exist yet. */
async function resolveTags(q: Q, ids: number[] = [], names: string[] = []): Promise<number[]> {
  const out = [...ids];
  for (const name of names.map((n) => n.trim()).filter(Boolean)) {
    const found = await q.get<{ id: number }>("SELECT id FROM tags WHERE name = ? COLLATE NOCASE", [name]);
    out.push(found?.id ?? (await saveTag(q, name)));
  }
  return out;
}

function validate(input: TransactionInput) {
  if (!input.description.trim()) throw new InputError("Informe uma descrição.");
  if (!Number.isInteger(input.amount_cents) || input.amount_cents <= 0) throw new InputError("Informe um valor maior que zero.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new InputError("Data inválida.");
  if (input.kind === "transfer") {
    if (input.origin.type !== "account") throw new InputError("Transferências saem de uma conta.");
    if (!input.to_account_id) throw new InputError("Escolha a conta de destino.");
    if (input.to_account_id === input.origin.id) throw new InputError("Origem e destino precisam ser contas diferentes.");
  }
  if (input.invoice_month && !/^\d{4}-\d{2}$/.test(input.invoice_month)) throw new InputError("Fatura inválida.");
  if (input.repeat?.mode === "installment" && (input.repeat.count < 2 || input.repeat.count > 480)) throw new InputError("Parcelas entre 2 e 480.");
}

const monthsBetween = (from: YearMonth, to: YearMonth) => {
  const [a, b] = [parseYm(from), parseYm(to)];
  return (b.year - a.year) * 12 + b.month - a.month;
};

/** Creates a lançamento (and its installments or fixed occurrences). Returns the ids created. */
export async function createTransaction(q: Q, input: TransactionInput): Promise<number[]> {
  validate(input);
  const repeat = input.repeat ?? { mode: "none" };
  const sign = input.kind === "expense" ? -1 : 1;
  const count = repeat.mode === "installment" ? repeat.count : repeat.mode === "fixed" ? fixedHorizon(repeat.periodicity) : 1;
  const periodicity = repeat.mode === "none" ? "monthly" : repeat.periodicity;
  const amounts = installmentAmounts(sign * input.amount_cents, count, repeat.mode === "installment" ? repeat.value : "each");
  const series = repeat.mode === "none" ? null : randomUUID();
  const cycle = input.origin.type === "card" ? await cardCycle(q, input.origin.id) : null;
  const dateInvoice = cycle ? invoiceMonthFor(input.date, cycle) : null;
  const firstInvoice = dateInvoice && (input.invoice_month ?? dateInvoice);
  const invoiceShift = dateInvoice && firstInvoice ? monthsBetween(dateInvoice, firstInvoice) : 0;
  const tags = await resolveTags(q, input.tag_ids, input.new_tags);
  const budget = await budgetColumns(q, input.kind === "expense" ? (input.budget ?? null) : null);
  const today = todayIso();
  const ids: number[] = [];

  for (let i = 0; i < count; i++) {
    const date = occurrenceDate(input.date, periodicity, i);
    // Card installments go to consecutive invoices; fixed card charges follow their own date, moved by the same months as the first one.
    const invoice = cycle ? (repeat.mode === "installment" ? addMonths(firstInvoice!, i) : addMonths(invoiceMonthFor(date, cycle), invoiceShift)) : null;
    const paid = cycle ? 1 : i === 0 ? (input.paid ? 1 : 0) : date <= today && input.paid ? 1 : 0;
    const r = await q.run(
      `INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, to_account_id, card_id, invoice_month,
         category_id, notes, series_id, series_kind, periodicity, installment_number, installment_total, budget_rule, budget_part_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.kind,
        input.description.trim(),
        amounts[i],
        date,
        repeat.mode === "installment" ? input.date : date,
        paid,
        input.origin.type === "account" ? input.origin.id : null,
        input.kind === "transfer" ? (input.to_account_id ?? null) : null,
        input.origin.type === "card" ? input.origin.id : null,
        invoice,
        input.category_id,
        input.notes?.trim() || null,
        series,
        repeat.mode === "none" ? null : repeat.mode,
        repeat.mode === "none" ? null : periodicity,
        series ? i + 1 : null,
        repeat.mode === "installment" ? count : null,
        ...budget,
      ],
    );
    ids.push(r.lastInsertRowid);
    if (tags.length) await setTags(q, r.lastInsertRowid, tags);
  }
  return ids;
}

export type Scope = "one" | "future" | "all";

/** Rows touched by an edit or a removal: the row alone, it and the next ones of its series, or the whole series. */
async function scopeIds(q: Q, id: number, scope: Scope): Promise<number[]> {
  const row = await q.get<{ series_id: string | null; date: string; installment_number: number | null }>("SELECT series_id, date, installment_number FROM transactions WHERE id = ?", [id]);
  if (!row) throw new InputError("Lançamento não encontrado.");
  if (!row.series_id || scope === "one") return [id];
  const rows =
    scope === "all"
      ? await q.all<{ id: number }>("SELECT id FROM transactions WHERE series_id = ?", [row.series_id])
      : await q.all<{ id: number }>("SELECT id FROM transactions WHERE series_id = ? AND (installment_number >= ? OR (installment_number IS NULL AND date >= ?))", [row.series_id, row.installment_number ?? 0, row.date]);
  return rows.map((r) => r.id);
}

export type TransactionPatch = {
  description?: string;
  /** Positive; per occurrence. */
  amount_cents?: number;
  date?: IsoDate;
  paid?: boolean;
  origin?: Origin;
  to_account_id?: number | null;
  category_id?: number | null;
  notes?: string | null;
  tag_ids?: number[];
  new_tags?: string[];
  invoice_month?: YearMonth;
  /** Expenses only. */
  budget?: BudgetPlace;
};

type MoneyRow = { amount_cents: number; date: string; paid: number; account_id: number | null; to_account_id: number | null };

/** Whether a patch changes the money of a lançamento. The form always sends every field. */
const changesMoney = (row: MoneyRow, patch: TransactionPatch) =>
  (patch.amount_cents !== undefined && patch.amount_cents !== Math.abs(row.amount_cents)) ||
  (patch.date !== undefined && patch.date !== row.date) ||
  (patch.paid !== undefined && Number(patch.paid) !== row.paid) ||
  (patch.origin !== undefined && (patch.origin.type !== "account" || patch.origin.id !== row.account_id)) ||
  (patch.to_account_id !== undefined && (patch.to_account_id ?? null) !== row.to_account_id);

/** The lançamentos of an investment follow its move: changed alone, the two would tell different stories. */
async function refuseInvestment(q: Q, id: number) {
  if (await q.get("SELECT 1 FROM transactions WHERE id = ? AND investment_move_id IS NOT NULL", [id])) throw new InputError("Este lançamento veio de Investimentos. Altere ou exclua por lá.");
}

export async function updateTransaction(q: Q, id: number, patch: TransactionPatch, scope: Scope = "one") {
  const current = await q.get<MoneyRow & { type: string; card_id: number | null }>("SELECT type, card_id, amount_cents, date, paid, account_id, to_account_id FROM transactions WHERE id = ?", [id]);
  if (!current) throw new InputError("Lançamento não encontrado.");
  if (changesMoney(current, patch)) await refuseInvestment(q, id);
  // A bill payment belongs to its card and account; changing the origin would detach it from the bill.
  if (current.type === "invoice_payment" && patch.origin) throw new InputError("Edite o pagamento pela fatura do cartão.");
  if (patch.description !== undefined && !patch.description.trim()) throw new InputError("Informe uma descrição.");
  if (patch.amount_cents !== undefined && (!Number.isInteger(patch.amount_cents) || patch.amount_cents <= 0)) throw new InputError("Informe um valor maior que zero.");
  const ids = await scopeIds(q, id, scope);
  const sign = current.type === "expense" || current.type === "invoice_payment" ? -1 : current.type === "adjustment" ? Math.sign(current.amount_cents) || 1 : 1;

  const budget = patch.budget !== undefined && current.type === "expense" ? await budgetColumns(q, patch.budget) : null;
  const tags = patch.tag_ids || patch.new_tags ? await resolveTags(q, patch.tag_ids, patch.new_tags) : null;

  for (const target of ids) {
    const sets: string[] = [];
    const args: (string | number | null)[] = [];
    const set = (col: string, value: string | number | null) => {
      sets.push(`${col} = ?`);
      args.push(value);
    };
    if (patch.description !== undefined) set("description", patch.description.trim());
    if (patch.amount_cents !== undefined) set("amount_cents", sign * patch.amount_cents);
    if (patch.category_id !== undefined) set("category_id", patch.category_id);
    if (patch.notes !== undefined) set("notes", patch.notes?.trim() || null);
    if (patch.to_account_id !== undefined && current.type === "transfer") set("to_account_id", patch.to_account_id);
    if (budget) {
      set("budget_rule", budget[0]);
      set("budget_part_id", budget[1]);
    }
    if (target === id) {
      if (patch.paid !== undefined) set("paid", patch.paid ? 1 : 0);
      if (patch.date !== undefined) {
        set("date", patch.date);
        const series = await q.get<{ series_kind: string | null }>("SELECT series_kind FROM transactions WHERE id = ?", [id]);
        if (series?.series_kind !== "installment") set("purchase_date", patch.date);
      }
    }
    if (patch.origin) {
      if (patch.origin.type === "account") {
        set("account_id", patch.origin.id);
        set("card_id", null);
        set("invoice_month", null);
      } else {
        const cycle = await cardCycle(q, patch.origin.id);
        const row = await q.get<{ date: string }>("SELECT date FROM transactions WHERE id = ?", [target]);
        set("account_id", null);
        set("card_id", patch.origin.id);
        set("paid", 1);
        set("invoice_month", invoiceMonthFor(target === id && patch.date ? patch.date : row!.date, cycle));
      }
    } else if (target === id && patch.date && current.card_id && !patch.invoice_month) {
      set("invoice_month", invoiceMonthFor(patch.date, await cardCycle(q, current.card_id)));
    }
    if (patch.invoice_month && target === id) set("invoice_month", patch.invoice_month);
    if (sets.length) await q.run(`UPDATE transactions SET ${sets.join(", ")} WHERE id = ?`, [...args, target]);
    if (tags) await setTags(q, target, tags);
  }
  return ids.length;
}

export async function deleteTransaction(q: Q, id: number, scope: Scope = "one") {
  const ids = await scopeIds(q, id, scope);
  for (const target of ids) {
    await refuseInvestment(q, target);
    await q.run("DELETE FROM transactions WHERE id = ?", [target]);
  }
  return ids.length;
}

export async function setPaid(q: Q, id: number, paid: boolean) {
  if (await q.get("SELECT 1 FROM transactions WHERE id = ? AND paid <> ?", [id, paid ? 1 : 0])) await refuseInvestment(q, id);
  await q.run("UPDATE transactions SET paid = ? WHERE id = ? AND card_id IS NULL", [paid ? 1 : 0, id]);
}

/** Pays (part of) a card bill from an account: an "invoice_payment" row on both. */
export async function payInvoice(q: Q, args: { card_id: number; month: YearMonth; account_id: number; amount_cents: number; date: IsoDate }) {
  if (args.amount_cents <= 0) throw new InputError("Informe o valor pago.");
  const card = await q.get<{ name: string }>("SELECT name FROM cards WHERE id = ?", [args.card_id]);
  if (!card) throw new InputError("Cartão não encontrado.");
  const category = await q.get<{ id: number }>("SELECT id FROM categories WHERE system_key = 'invoice_payment'");
  await q.run(
    `INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, card_id, invoice_month, category_id)
     VALUES ('invoice_payment', 'Pagamento de fatura', ?, ?, ?, 1, ?, ?, ?, ?)`,
    [-args.amount_cents, args.date, args.date, args.account_id, args.card_id, args.month, category?.id ?? null],
  );
}

/** "Ajuste de saldo": one row with the difference between the informed balance and the current one. */
export async function adjustBalance(q: Q, args: { account_id: number; target_cents: number; date: IsoDate; description?: string }) {
  const row = await q.get<{ balance: number }>(
    `SELECT coalesce(sum(CASE WHEN type = 'transfer' THEN (CASE WHEN account_id = ? THEN -amount_cents ELSE amount_cents END) ELSE amount_cents END), 0) AS balance
     FROM transactions WHERE (account_id = ? OR to_account_id = ?) AND paid = 1`,
    [args.account_id, args.account_id, args.account_id],
  );
  const delta = args.target_cents - (row?.balance ?? 0);
  if (delta === 0) return 0;
  const category = await q.get<{ id: number }>("SELECT id FROM categories WHERE system_key = ?", [delta > 0 ? "adjustment_in" : "adjustment_out"]);
  await q.run(
    `INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, category_id) VALUES ('adjustment', ?, ?, ?, ?, 1, ?, ?)`,
    [args.description?.trim() || "Ajuste de saldo", delta, args.date, args.date, args.account_id, category?.id ?? null],
  );
  return delta;
}

export type AccountInput = { name: string; institution?: string | null; kind?: string; color?: string | null; include_in_total?: boolean; initial_balance_cents?: number };

export async function saveAccount(q: Q, input: AccountInput, id?: number) {
  if (!input.name.trim()) throw new InputError("Informe o nome da conta.");
  if (id) {
    await q.run("UPDATE accounts SET name = ?, institution = ?, kind = ?, color = ?, include_in_total = ? WHERE id = ?", [input.name.trim(), input.institution ?? null, input.kind ?? "checking", input.color ?? null, input.include_in_total === false ? 0 : 1, id]);
    return id;
  }
  const r = await q.run("INSERT INTO accounts (name, institution, kind, color, include_in_total, position) VALUES (?, ?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM accounts))", [
    input.name.trim(),
    input.institution ?? null,
    input.kind ?? "checking",
    input.color ?? null,
    input.include_in_total === false ? 0 : 1,
  ]);
  if (input.initial_balance_cents) await adjustBalance(q, { account_id: r.lastInsertRowid, target_cents: input.initial_balance_cents, date: todayIso(), description: "Saldo inicial" });
  return r.lastInsertRowid;
}

/** "Não somar no Saldo Geral" on the account page: counts (or not) the account in the overview's total and list. */
export async function setAccountInTotal(q: Q, id: number, inTotal: boolean) {
  const r = await q.run("UPDATE accounts SET include_in_total = ? WHERE id = ?", [inTotal ? 1 : 0, id]);
  if (r.changes === 0) throw new InputError("Conta não encontrada.");
}

export async function archiveAccount(q: Q, id: number, archived: boolean) {
  await q.run("UPDATE accounts SET archived = ? WHERE id = ?", [archived ? 1 : 0, id]);
}

export async function deleteAccount(q: Q, id: number) {
  const used = await q.get<{ n: number }>("SELECT count(*) AS n FROM transactions WHERE account_id = ? OR to_account_id = ?", [id, id]);
  if (used && used.n > 0) throw new InputError("Esta conta tem lançamentos. Arquive em vez de excluir.");
  if (await q.get("SELECT 1 FROM investments WHERE account_id = ?", [id])) throw new InputError("Esta conta tem investimentos. Arquive em vez de excluir.");
  await q.run("DELETE FROM investment_accounts WHERE account_id = ?", [id]);
  await q.run("UPDATE cards SET payment_account_id = NULL WHERE payment_account_id = ?", [id]);
  await q.run("DELETE FROM accounts WHERE id = ?", [id]);
}

export type CardInput = { name: string; institution?: string | null; color?: string | null; limit_cents: number; closing_day: number; due_day: number; payment_account_id?: number | null };

export async function saveCard(q: Q, input: CardInput, id?: number) {
  if (!input.name.trim()) throw new InputError("Informe o nome do cartão.");
  for (const day of [input.closing_day, input.due_day]) if (!Number.isInteger(day) || day < 1 || day > 31) throw new InputError("Dias de fechamento e vencimento entre 1 e 31.");
  const values = [input.name.trim(), input.institution ?? null, input.color ?? null, input.limit_cents, input.closing_day, input.due_day, input.payment_account_id ?? null];
  if (id) {
    await q.run("UPDATE cards SET name = ?, institution = ?, color = ?, limit_cents = ?, closing_day = ?, due_day = ?, payment_account_id = ? WHERE id = ?", [...values, id]);
    return id;
  }
  const r = await q.run("INSERT INTO cards (name, institution, color, limit_cents, closing_day, due_day, payment_account_id, position) VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM cards))", values);
  return r.lastInsertRowid;
}

export async function archiveCard(q: Q, id: number, archived: boolean) {
  await q.run("UPDATE cards SET archived = ? WHERE id = ?", [archived ? 1 : 0, id]);
}

export type CategoryInput = { name: string; kind: "expense" | "income"; color: string; icon: string; parent_id?: number | null };

export async function saveCategory(q: Q, input: CategoryInput, id?: number) {
  if (!input.name.trim()) throw new InputError("Informe o nome da categoria.");
  if (input.parent_id) {
    const parent = await q.get<{ kind: string; parent_id: number | null }>("SELECT kind, parent_id FROM categories WHERE id = ?", [input.parent_id]);
    if (!parent || parent.kind !== input.kind) throw new InputError("A categoria principal precisa ser do mesmo tipo.");
    if (parent.parent_id) throw new InputError("Subcategorias não podem ter subcategorias.");
    if (id && input.parent_id === id) throw new InputError("Uma categoria não pode ser subcategoria dela mesma.");
  }
  const color = input.color.replace("#", "").toLowerCase();
  if (id) {
    await q.run("UPDATE categories SET name = ?, color = ?, icon = ?, parent_id = ? WHERE id = ? AND system_key IS NULL", [input.name.trim(), color, input.icon, input.parent_id ?? null, id]);
    return id;
  }
  const r = await q.run("INSERT INTO categories (name, kind, color, icon, parent_id) VALUES (?, ?, ?, ?, ?)", [input.name.trim(), input.kind, color, input.icon, input.parent_id ?? null]);
  return r.lastInsertRowid;
}

/** Removes a category: its lançamentos (and subcategories) move to `moveTo`, or lose the category. */
export async function deleteCategory(q: Q, id: number, moveTo: number | null = null) {
  const cat = await q.get<{ system_key: string | null }>("SELECT system_key FROM categories WHERE id = ?", [id]);
  if (!cat) throw new InputError("Categoria não encontrada.");
  if (cat.system_key) throw new InputError("Esta categoria é do sistema e não pode ser excluída.");
  await q.run("UPDATE transactions SET category_id = ? WHERE category_id = ?", [moveTo, id]);
  await q.run("UPDATE categories SET parent_id = NULL WHERE parent_id = ?", [id]);
  await q.run("DELETE FROM categories WHERE id = ?", [id]);
}

export async function archiveCategory(q: Q, id: number, archived: boolean) {
  await q.run("UPDATE categories SET archived = ? WHERE id = ? AND system_key IS NULL", [archived ? 1 : 0, id]);
}

export async function saveTag(q: Q, name: string, id?: number) {
  const clean = name.trim();
  if (!clean) throw new InputError("Informe o nome da tag.");
  const clash = await q.get<{ id: number }>("SELECT id FROM tags WHERE name = ? COLLATE NOCASE", [clean]);
  if (clash && clash.id !== id) throw new InputError("Já existe uma tag com esse nome.");
  if (id) {
    await q.run("UPDATE tags SET name = ? WHERE id = ?", [clean, id]);
    return id;
  }
  return (await q.run("INSERT INTO tags (name) VALUES (?)", [clean])).lastInsertRowid;
}

export async function deleteTag(q: Q, id: number) {
  await q.run("DELETE FROM transaction_tags WHERE tag_id = ?", [id]);
  await q.run("DELETE FROM tags WHERE id = ?", [id]);
}

export async function setSetting(q: Q, key: string, value: string) {
  await q.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [key, value]);
}

/** Bulk actions of the "Selecionar" mode. */
export type BulkOp = "paid" | "unpaid" | "delete" | { category_id: number | null } | { budget: BudgetPlace };

export async function bulkTransactions(q: Q, ids: number[], op: BulkOp) {
  // The lançamentos of an investment are changed through it: a selection that has some of them changes only the others.
  if (op === "delete" || op === "paid" || op === "unpaid") {
    const linked = new Set((await q.all<{ id: number }>(`SELECT id FROM transactions WHERE investment_move_id IS NOT NULL AND id IN (${ids.map(() => "?").join(", ") || "NULL"})`, ids)).map((r) => r.id));
    ids = ids.filter((id) => !linked.has(id));
  }
  const budget = typeof op === "object" && "budget" in op ? await budgetColumns(q, op.budget) : null;
  for (const id of ids) {
    if (op === "delete") await deleteTransaction(q, id);
    else if (op === "paid" || op === "unpaid") await setPaid(q, id, op === "paid");
    else if (budget) await q.run("UPDATE transactions SET budget_rule = ?, budget_part_id = ? WHERE id = ? AND type = 'expense'", [...budget, id]);
    else if ("category_id" in op) await q.run("UPDATE transactions SET category_id = ? WHERE id = ? AND type IN ('expense','income')", [op.category_id, id]);
  }
  return ids.length;
}
