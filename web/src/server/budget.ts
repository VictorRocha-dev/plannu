// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { budgetMonth, PART_COLORS, placeOfRow, type BudgetEntry, type BudgetMonth, type BudgetPlace, type BudgetPlan, type MonthValues, type PartKind } from "@/domain/budget";
import { addMonths, firstDay, lastDay, monthOf, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { InputError } from "./mutations";
import type { Q } from "./sql";

// Budget, as plain functions over a query helper (testable in memory).
// The month of a lançamento is the one of its date: a card purchase counts when it was made, each installment in its own month.

export type BudgetInput = {
  total_cents: number;
  /** In order. `id` null = a new part. */
  parts: { id: number | null; name: string; icon: string; color: string; kind: PartKind; amount_cents: number }[];
};

/** Bill payments, transfers and adjustments are other types; moves of the reserve are not spending. */
const SPENDING = "t.type = 'expense' AND t.reserve_kind IS NULL AND t.date BETWEEN ? AND ?";
const IN_RESERVE = "(SELECT account_id FROM reserve_accounts)";
const SAVED = `t.paid = 1 AND t.date BETWEEN ? AND ? AND ((t.type = 'transfer' AND t.to_account_id IN ${IN_RESERVE} AND t.account_id NOT IN ${IN_RESERVE}) OR (t.type = 'income' AND t.reserve_kind = 'deposit'))`;
/** A refund on a card is not income. */
const INCOME = "t.type = 'income' AND t.reserve_kind IS NULL AND t.card_id IS NULL AND t.paid = 1 AND t.date BETWEEN ? AND ?";

const isCents = (v: number) => Number.isSafeInteger(v) && v >= 0;
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** Null until the user creates it. */
export async function readBudget(q: Q): Promise<BudgetPlan | null> {
  const row = await q.get<{ total_cents: number }>("SELECT total_cents FROM budget WHERE id = 1");
  if (!row) return null;
  return { total_cents: row.total_cents, parts: await q.all<BudgetPlan["parts"][number]>("SELECT id, name, icon, color, kind, amount_cents FROM budget_parts ORDER BY position, id") };
}

async function readMonthValues(q: Q, month: YearMonth): Promise<MonthValues | null> {
  const row = await q.get<{ total_cents: number }>("SELECT total_cents FROM budget_months WHERE month = ?", [month]);
  if (!row) return null;
  const amounts = await q.all<{ part_id: number; amount_cents: number }>("SELECT part_id, amount_cents FROM budget_month_parts WHERE month = ?", [month]);
  return { total_cents: row.total_cents, amounts: Object.fromEntries(amounts.map((a) => [a.part_id, a.amount_cents])) };
}

export type BudgetView = BudgetMonth & {
  month: YearMonth;
  plan: BudgetPlan;
  /** This month has values of its own. */
  adjusted: boolean;
};

export async function readBudgetMonth(q: Q, month: YearMonth): Promise<BudgetView | null> {
  const plan = await readBudget(q);
  if (!plan) return null;
  const period = [firstDay(month), lastDay(month)];
  const entries = await q.all<BudgetEntry>(
    `SELECT t.budget_rule, t.budget_part_id, -sum(t.amount_cents) AS cents, -sum(CASE WHEN t.paid = 0 THEN t.amount_cents ELSE 0 END) AS pending_cents
     FROM transactions t WHERE ${SPENDING} GROUP BY t.budget_rule, t.budget_part_id`,
    period,
  );
  const saved = (await q.get<{ cents: number }>(`SELECT coalesce(sum(t.amount_cents), 0) AS cents FROM transactions t WHERE ${SAVED}`, period))!.cents;
  const own = await readMonthValues(q, month);
  return { ...budgetMonth(plan, entries, saved, own), month, plan, adjusted: own !== null };
}

/** Lançamentos behind one place of a month, newest first. A saving part also has what went into the reserve. */
export async function budgetTransactions(q: Q, month: YearMonth, place: BudgetPlace): Promise<Transaction[]> {
  const plan = await readBudget(q);
  if (!plan) return [];
  const period = [firstDay(month), lastDay(month)];
  const saving = plan.parts.some((p) => p.id === place && p.kind === "saving");
  const rows = await q.all<Transaction>(
    `SELECT t.*, (SELECT group_concat(tag_id) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tag_ids
     FROM transactions t WHERE (${SPENDING})${saving ? ` OR (${SAVED})` : ""} ORDER BY t.date DESC, t.id DESC`,
    saving ? [...period, ...period] : period,
  );
  return rows.filter((t) => t.type !== "expense" || placeOfRow(t) === place);
}

/** Place of the newest lançamento of each category, to start the next one from it. Empty without a budget. */
export async function lastPlaces(q: Q): Promise<Record<number, BudgetPlace>> {
  const rows = await q.all<{ category_id: number; budget_rule: "part" | "free"; budget_part_id: number | null }>(
    `SELECT category_id, budget_rule, budget_part_id FROM transactions
     WHERE id IN (SELECT max(id) FROM transactions WHERE budget_rule IS NOT NULL AND category_id IS NOT NULL GROUP BY category_id)`,
  );
  return Object.fromEntries(rows.map((r) => [r.category_id, placeOfRow(r)]));
}

/** `cents`: average income of a month, in whole R$ 100. */
export type UsualIncome = { cents: number; months: number };

const INCOME_MONTHS = 6;

/** A help for who already has history, from the last full months with income. Null for who is starting. */
export async function usualIncome(q: Q, today: IsoDate = todayIso()): Promise<UsualIncome | null> {
  const now = monthOf(today);
  const { cents, months } = (await q.get<UsualIncome>(`SELECT coalesce(sum(t.amount_cents), 0) AS cents, count(DISTINCT substr(t.date, 1, 7)) AS months FROM transactions t WHERE ${INCOME}`, [
    firstDay(addMonths(now, -INCOME_MONTHS)),
    lastDay(addMonths(now, -1)),
  ]))!;
  const average = Math.floor(cents / Math.max(1, months) / 10000) * 10000;
  return average > 0 ? { cents: average, months } : null;
}

function checkAmounts(total: number, amounts: number[]) {
  if (amounts.some((v) => !isCents(v))) throw new InputError("Informe o valor de cada parte.");
  if (amounts.reduce((s, v) => s + v, 0) > total) throw new InputError("As partes somam mais do que o valor do mês.");
}

function validate(input: BudgetInput) {
  if (!isCents(input.total_cents) || input.total_cents === 0) throw new InputError("Informe o valor que você quer organizar.");
  if (!input.parts.length) throw new InputError("Crie pelo menos uma parte.");
  const names = input.parts.map((p) => p.name.trim().toLowerCase());
  if (names.some((n) => !n)) throw new InputError("Dê um nome para cada parte.");
  if (names.some((n) => n.length > 30)) throw new InputError("Use nomes de até 30 letras.");
  if (names.includes("livre")) throw new InputError("“Livre” já é o nome do que sobra. Escolha outro.");
  if (new Set(names).size < names.length) throw new InputError("Duas partes estão com o mesmo nome.");
  if (input.parts.some((p) => p.kind !== "spending" && p.kind !== "saving")) throw new InputError("Parte inválida.");
  if (input.parts.some((p) => !PART_COLORS.includes(p.color))) throw new InputError("Cor inválida.");
  if (input.parts.filter((p) => p.kind === "saving").length > 1) throw new InputError("Só uma parte pode ser para guardar.");
  if (input.parts.some((p) => p.amount_cents === 0)) throw new InputError("Informe o valor de cada parte.");
  checkAmounts(input.total_cents, input.parts.map((p) => p.amount_cents));
}

export async function saveBudget(q: Q, input: BudgetInput, today: IsoDate = todayIso()) {
  validate(input);
  const now = monthOf(today);
  const before = await readBudget(q);
  for (const p of input.parts) if (p.id !== null && !before?.parts.some((b) => b.id === p.id)) throw new InputError("Parte não encontrada.");

  const sameValues =
    before !== null &&
    before.total_cents === input.total_cents &&
    before.parts.length === input.parts.length &&
    input.parts.every((p) => before.parts.some((b) => b.id === p.id && b.amount_cents === p.amount_cents));
  if (before && !sameValues) {
    await keepPastMonths(q, before, now);
    // The current and the next months follow the new plan.
    await q.run("DELETE FROM budget_month_parts WHERE month >= ?", [now]);
    await q.run("DELETE FROM budget_months WHERE month >= ?", [now]);
  }

  await q.run("INSERT INTO budget (id, total_cents, since) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET total_cents = excluded.total_cents", [input.total_cents, now]);
  for (const b of before?.parts ?? []) if (!input.parts.some((p) => p.id === b.id)) await removePart(q, b.id);
  for (const [position, p] of input.parts.entries()) {
    const values = [p.name.trim(), p.icon, p.color, p.kind, p.amount_cents, position];
    if (p.id === null) await q.run("INSERT INTO budget_parts (name, icon, color, kind, amount_cents, position) VALUES (?, ?, ?, ?, ?, ?)", values);
    else await q.run("UPDATE budget_parts SET name = ?, icon = ?, color = ?, kind = ?, amount_cents = ?, position = ? WHERE id = ?", [...values, p.id]);
  }
}

/** Closed months keep the values they had, so a new plan does not rewrite them. */
async function keepPastMonths(q: Q, plan: BudgetPlan, now: YearMonth) {
  const { since } = (await q.get<{ since: YearMonth }>("SELECT since FROM budget WHERE id = 1"))!;
  for (let month = since; month < now; month = addMonths(month, 1)) {
    if (await q.get("SELECT 1 FROM budget_months WHERE month = ?", [month])) continue;
    await writeMonth(q, month, { total_cents: plan.total_cents, amounts: Object.fromEntries(plan.parts.map((p) => [p.id, p.amount_cents])) });
  }
}

async function writeMonth(q: Q, month: YearMonth, values: MonthValues) {
  await q.run("INSERT INTO budget_months (month, total_cents) VALUES (?, ?) ON CONFLICT (month) DO UPDATE SET total_cents = excluded.total_cents", [month, values.total_cents]);
  await q.run("DELETE FROM budget_month_parts WHERE month = ?", [month]);
  for (const [part, cents] of Object.entries(values.amounts)) await q.run("INSERT INTO budget_month_parts (month, part_id, amount_cents) VALUES (?, ?, ?)", [month, Number(part), cents]);
}

/** Its lançamentos stay, in no part. */
async function removePart(q: Q, id: number) {
  await q.run("UPDATE transactions SET budget_rule = NULL, budget_part_id = NULL WHERE budget_part_id = ?", [id]);
  await q.run("DELETE FROM budget_month_parts WHERE part_id = ?", [id]);
  await q.run("DELETE FROM budget_parts WHERE id = ?", [id]);
}

/** Values for one month only; null goes back to the plan. */
export async function saveBudgetMonth(q: Q, month: YearMonth, values: MonthValues | null) {
  if (!isMonth(month)) throw new InputError("Mês inválido.");
  const plan = await readBudget(q);
  if (!plan) throw new InputError("Crie o orçamento primeiro.");
  if (!values) {
    await q.run("DELETE FROM budget_month_parts WHERE month = ?", [month]);
    await q.run("DELETE FROM budget_months WHERE month = ?", [month]);
    return;
  }
  if (!isCents(values.total_cents) || values.total_cents === 0) throw new InputError("Informe o valor deste mês.");
  const amounts = Object.fromEntries(plan.parts.map((p) => [p.id, values.amounts[p.id] ?? p.amount_cents]));
  checkAmounts(values.total_cents, Object.values(amounts));
  await writeMonth(q, month, { total_cents: values.total_cents, amounts });
}

/** The lançamentos stay; only the plan and the choices made for it go. */
export async function deleteBudget(q: Q) {
  await q.run("UPDATE transactions SET budget_rule = NULL, budget_part_id = NULL WHERE budget_rule IS NOT NULL");
  for (const table of ["budget_month_parts", "budget_months", "budget_parts", "budget"]) await q.run(`DELETE FROM ${table}`);
}
