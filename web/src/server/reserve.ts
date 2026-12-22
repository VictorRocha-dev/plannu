// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { addDays, addMonths, monthOf, todayIso, type IsoDate, type YearMonth } from "@/domain/dates";
import { accruedYield, annualYield, MAX_MILESTONES, milestonesOf, normalizeMilestones, reachedMilestone, WITHDRAW_REASONS, type MoveKind, type ReservePlan, type WithdrawReason, type YieldKind } from "@/domain/reserve";
import { createTransaction, InputError, saveAccount } from "./mutations";
import type { Q } from "./sql";

// Emergency reserve, as plain functions over a query helper (testable in memory).

export type ReserveInput = Omit<ReservePlan, "celebrated_cents" | "yield_since">;

/** Account opened together with the reserve, out of the Saldo Geral. */
export type NewReserveAccount = { name: string; institution: string | null; color: string | null; balance_cents: number };

export type MoveInput = {
  kind: MoveKind;
  /** Positive. */
  amount_cents: number;
  /** Reserve account. */
  account_id: number;
  /** Where it comes from or goes to; null = outside the app's accounts (income or expense). */
  other_account_id: number | null;
  date: IsoDate;
  /** Withdrawals only. */
  reason?: WithdrawReason | null;
  notes?: string | null;
};

export type ReserveMovement = {
  id: number;
  date: IsoDate;
  description: string;
  type: string;
  /** Null = not made on the reserve page. */
  reserve_kind: MoveKind | "yield" | null;
  reason: WithdrawReason | null;
  notes: string | null;
  /** Account on the other side of a transfer. */
  other_account: string | null;
  /** Positive = money into the reserve. */
  cents: number;
  balance_cents: number;
};

export type Reserve = {
  plan: ReservePlan;
  /** Linked accounts plus the extra amount. */
  current_cents: number;
  accounts: { id: number; name: string; institution: string | null; color: string | null; balance_cents: number; include_in_total: number }[];
  /** Estimated yield not posted yet, before taxes. */
  pending_yield_cents: number;
};

type Row = Omit<ReservePlan, "milestones" | "account_ids"> & { milestones: string | null };

/** Effect of a transaction on the linked accounts together; moves between two of them cancel out. */
const DELTA = `(CASE WHEN t.account_id IN (SELECT account_id FROM reserve_accounts) THEN (CASE WHEN t.type = 'transfer' THEN -t.amount_cents ELSE t.amount_cents END) ELSE 0 END
  + CASE WHEN t.type = 'transfer' AND t.to_account_id IN (SELECT account_id FROM reserve_accounts) THEN t.amount_cents ELSE 0 END)`;
const TOUCHES = "t.paid = 1 AND (t.account_id IN (SELECT account_id FROM reserve_accounts) OR t.to_account_id IN (SELECT account_id FROM reserve_accounts))";

async function readPlan(q: Q): Promise<ReservePlan | null> {
  const row = await q.get<Row>("SELECT target_cents, extra_cents, yield_kind, cdi_share, cdi_rate, fixed_rate, plan_mode, monthly_cents, target_month, milestones, celebrated_cents, yield_since FROM reserve WHERE id = 1");
  if (!row) return null;
  const ids = await q.all<{ account_id: number }>("SELECT account_id FROM reserve_accounts ORDER BY account_id");
  return { ...row, milestones: row.milestones ? (JSON.parse(row.milestones) as number[]) : null, account_ids: ids.map((r) => r.account_id) };
}

/** Null until the user sets a target. */
export async function readReserve(q: Q, today: IsoDate = todayIso()): Promise<Reserve | null> {
  const plan = await readPlan(q);
  if (!plan) return null;
  const accounts = await q.all<Reserve["accounts"][number]>(
    `SELECT a.id, a.name, a.institution, a.color, a.include_in_total,
       coalesce((SELECT sum(CASE WHEN t.type = 'transfer' AND t.account_id = a.id THEN -t.amount_cents ELSE t.amount_cents END)
                 FROM transactions t WHERE (t.account_id = a.id OR t.to_account_id = a.id) AND t.paid = 1), 0) AS balance_cents
     FROM reserve_accounts r JOIN accounts a ON a.id = r.account_id ORDER BY a.position, a.name`,
  );
  // Yesterday is the last closed day.
  const until = addDays(today, -1);
  const opening = (await q.get<{ cents: number }>(`SELECT coalesce(sum(${DELTA}), 0) AS cents FROM transactions t WHERE ${TOUCHES} AND t.date <= ?`, [plan.yield_since]))!.cents;
  const changes = await q.all<{ date: IsoDate; cents: number }>(`SELECT t.date, sum(${DELTA}) AS cents FROM transactions t WHERE ${TOUCHES} AND t.date > ? AND t.date <= ? GROUP BY t.date`, [plan.yield_since, until]);
  return {
    plan,
    accounts,
    current_cents: accounts.reduce((sum, a) => sum + a.balance_cents, plan.extra_cents),
    pending_yield_cents: accruedYield(opening, changes, plan.yield_since, until, annualYield(plan)),
  };
}

/** Money in and out of the linked accounts, newest first, with the balance after each one. */
export async function reserveMovements(q: Q, limit = 60): Promise<ReserveMovement[]> {
  const rows = await q.all<ReserveMovement>(
    `SELECT * FROM (
       SELECT t.id, t.date, t.description, t.type, t.reserve_kind, t.reserve_reason AS reason, t.notes,
         (SELECT a.name FROM accounts a WHERE t.type = 'transfer' AND a.id = CASE WHEN t.account_id IN (SELECT account_id FROM reserve_accounts) THEN t.to_account_id ELSE t.account_id END) AS other_account,
         ${DELTA} AS cents, sum(${DELTA}) OVER (ORDER BY t.date, t.id) AS balance_cents
       FROM transactions t WHERE ${TOUCHES}
     ) WHERE cents <> 0 ORDER BY date DESC, id DESC LIMIT ?`,
    [limit],
  );
  // A move edited as a lançamento can end up going the other way.
  return rows.map((m) => ((m.reserve_kind === "deposit" && m.cents < 0) || (m.reserve_kind === "withdrawal" && m.cents > 0) ? { ...m, reserve_kind: null } : m));
}

export type ReserveMonth = { month: YearMonth; balance_cents: number };

/** What was saved at the end of each of the last months, oldest first; the current month goes until today. */
export async function reserveHistory(q: Q, today: IsoDate = todayIso(), months = 12): Promise<ReserveMonth[]> {
  const plan = await readPlan(q);
  if (!plan) return [];
  const rows = await q.all<{ month: YearMonth; cents: number }>(`SELECT substr(t.date, 1, 7) AS month, sum(${DELTA}) AS cents FROM transactions t WHERE ${TOUCHES} GROUP BY 1`);
  const [{ since }] = await q.all<{ since: YearMonth }>("SELECT substr(created_at, 1, 7) AS since FROM reserve");
  const now = monthOf(today);
  return Array.from({ length: months }, (_, i) => {
    const month = addMonths(now, i - months + 1);
    // The current month takes everything, as the balance of the accounts does.
    const cents = rows.reduce((sum, r) => (month === now || r.month <= month ? sum + r.cents : sum), 0);
    // The money outside the app has no history: it counts from the month the reserve was set up.
    return { month, balance_cents: cents + (month === now || month >= since ? plan.extra_cents : 0) };
  });
}

const YIELD_KINDS: YieldKind[] = ["cdi", "savings", "fixed", "none"];
const isRate = (v: number, max: number) => Number.isFinite(v) && v >= 0 && v <= max;
const isCents = (v: number) => Number.isSafeInteger(v) && v >= 0;

export async function saveReserve(q: Q, input: ReserveInput, today: IsoDate = todayIso()) {
  if (!isCents(input.target_cents) || input.target_cents === 0) throw new InputError("Informe o valor da sua reserva.");
  if (!isCents(input.extra_cents)) throw new InputError("Valor guardado fora das contas inválido.");
  if (!isCents(input.monthly_cents)) throw new InputError("Valor por mês inválido.");
  if (!isRate(input.cdi_share, 5)) throw new InputError("Informe um percentual do CDI entre 0% e 500%.");
  if (!isRate(input.cdi_rate, 1)) throw new InputError("Informe uma taxa do CDI entre 0% e 100% ao ano.");
  if (!isRate(input.fixed_rate, 1)) throw new InputError("Informe um rendimento entre 0% e 100% ao ano.");
  if (!YIELD_KINDS.includes(input.yield_kind)) throw new InputError("Rendimento inválido.");
  if (input.milestones && input.milestones.length > MAX_MILESTONES) throw new InputError(`Use no máximo ${MAX_MILESTONES} etapas.`);
  if (input.plan_mode !== "monthly" && input.plan_mode !== "date") throw new InputError("Plano inválido.");
  if (input.plan_mode === "date" && !(input.target_month && /^\d{4}-(0[1-9]|1[0-2])$/.test(input.target_month) && input.target_month > monthOf(today))) throw new InputError("Escolha um mês depois deste.");
  const ids = [...new Set(input.account_ids)];
  for (const id of ids) {
    if (!(await q.get("SELECT 1 FROM accounts WHERE id = ?", [id]))) throw new InputError("Conta não encontrada.");
    // The same money would count as reserve and as investment.
    if (await q.get("SELECT 1 FROM investment_accounts WHERE account_id = ?", [id])) throw new InputError("Esta conta é dos seus investimentos. Escolha outra para a reserva.");
  }
  const milestones = input.milestones ? JSON.stringify(normalizeMilestones(input.milestones, input.target_cents)) : null;

  const before = await readPlan(q);
  await q.run(
    `INSERT INTO reserve (id, target_cents, extra_cents, yield_kind, cdi_share, cdi_rate, fixed_rate, plan_mode, monthly_cents, target_month, milestones, yield_since) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET target_cents = excluded.target_cents, extra_cents = excluded.extra_cents, yield_kind = excluded.yield_kind, cdi_share = excluded.cdi_share, cdi_rate = excluded.cdi_rate, fixed_rate = excluded.fixed_rate,
       plan_mode = excluded.plan_mode, monthly_cents = excluded.monthly_cents, target_month = excluded.target_month, milestones = excluded.milestones`,
    [input.target_cents, input.extra_cents, input.yield_kind, input.cdi_share, input.cdi_rate, input.fixed_rate, input.plan_mode, input.monthly_cents, input.target_month, milestones, today],
  );
  await q.run("DELETE FROM reserve_accounts");
  for (const id of ids) await q.run("INSERT INTO reserve_accounts (account_id) VALUES (?)", [id]);

  // What was already reached under the new steps is not news, so it is never celebrated.
  const changedAccounts = before !== null && before.account_ids.join() !== [...ids].sort((a, b) => a - b).join();
  // A newly linked account does not yield for the time before the link.
  if (changedAccounts) await q.run("UPDATE reserve SET yield_since = ? WHERE id = 1", [today]);
  const stepsBefore = before?.milestones ? JSON.stringify(before.milestones) : null;
  const changedSteps = !before || changedAccounts || before.target_cents !== input.target_cents || stepsBefore !== milestones || before.extra_cents !== input.extra_cents;
  if (changedSteps) {
    const reserve = (await readReserve(q, today))!;
    await q.run("UPDATE reserve SET celebrated_cents = ? WHERE id = 1", [reachedMilestone(milestonesOf(reserve.plan, reserve.current_cents))]);
  }
}

/** Saves the reserve with an account of its own, created here. The other linked accounts stay. */
export async function saveReserveWithAccount(q: Q, input: ReserveInput, account: NewReserveAccount, today: IsoDate = todayIso()) {
  if (!Number.isSafeInteger(account.balance_cents) || account.balance_cents < 0) throw new InputError("Informe quanto você já tem guardado.");
  const id = await saveAccount(q, { name: account.name, institution: account.institution, color: account.color, kind: "other", include_in_total: false, initial_balance_cents: account.balance_cents });
  await saveReserve(q, { ...input, account_ids: [...input.account_ids, id] }, today);
  return id;
}

const MOVE_NAMES: Record<MoveKind, string> = { deposit: "Guardado na reserva", withdrawal: "Resgate da reserva" };

/** Puts money in the reserve or takes it out: a transfer, or an income or expense when the other side is not an account of the app. */
export async function moveReserve(q: Q, input: MoveInput, today: IsoDate = todayIso()): Promise<number> {
  const deposit = input.kind === "deposit";
  if (!deposit && input.kind !== "withdrawal") throw new InputError("Movimento inválido.");
  if (!isCents(input.amount_cents) || input.amount_cents === 0) throw new InputError("Informe o valor.");
  // A date such as 2026-02-31 rolls over instead of failing.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(Date.parse(input.date)) || new Date(input.date).toISOString().slice(0, 10) !== input.date) throw new InputError("Informe uma data válida.");
  if (input.date > today) throw new InputError("Escolha uma data até hoje.");
  if (input.reason && !WITHDRAW_REASONS.includes(input.reason)) throw new InputError("Motivo inválido.");
  if (input.other_account_id === input.account_id) throw new InputError("Escolha duas contas diferentes.");
  const account = await q.get<{ balance: number }>(
    `SELECT coalesce((SELECT sum(CASE WHEN t.type = 'transfer' AND t.account_id = r.account_id THEN -t.amount_cents ELSE t.amount_cents END)
       FROM transactions t WHERE (t.account_id = r.account_id OR t.to_account_id = r.account_id) AND t.paid = 1), 0) AS balance
     FROM reserve_accounts r WHERE r.account_id = ?`,
    [input.account_id],
  );
  if (!account) throw new InputError("Escolha uma conta da reserva.");
  if (!deposit && input.amount_cents > account.balance) throw new InputError("O valor é maior do que o saldo guardado nesta conta.");
  if (input.other_account_id !== null) {
    if (!(await q.get("SELECT 1 FROM accounts WHERE id = ?", [input.other_account_id]))) throw new InputError("Conta não encontrada.");
    if (await q.get("SELECT 1 FROM reserve_accounts WHERE account_id = ?", [input.other_account_id])) throw new InputError("Esta conta já faz parte da reserva. Escolha outra.");
  }

  const base = { description: MOVE_NAMES[input.kind], amount_cents: input.amount_cents, date: input.date, paid: true, category_id: null, notes: input.notes?.trim() || null };
  const [id] =
    input.other_account_id === null
      ? await createTransaction(q, { ...base, kind: deposit ? "income" : "expense", origin: { type: "account", id: input.account_id } })
      : await createTransaction(q, { ...base, kind: "transfer", origin: { type: "account", id: deposit ? input.other_account_id : input.account_id }, to_account_id: deposit ? input.account_id : input.other_account_id });
  await q.run("UPDATE transactions SET reserve_kind = ?, reserve_reason = ? WHERE id = ?", [input.kind, deposit ? null : (input.reason ?? null), id]);
  return id;
}

/** Keeps a milestone from being celebrated twice. */
export async function markCelebrated(q: Q, cents: number) {
  if (!isCents(cents)) throw new InputError("Etapa inválida.");
  await q.run("UPDATE reserve SET celebrated_cents = max(celebrated_cents, ?) WHERE id = 1", [cents]);
}

/**
 * Adds the yield to a linked account. It is a balance adjustment: the account grows and the month's income does not.
 * The next estimate starts the day after `date`.
 */
export async function postReserveYield(q: Q, args: { account_id: number; amount_cents: number }, today: IsoDate = todayIso()) {
  if (!isCents(args.amount_cents) || args.amount_cents === 0) throw new InputError("Informe o valor do rendimento.");
  if (!(await q.get("SELECT 1 FROM reserve_accounts WHERE account_id = ?", [args.account_id]))) throw new InputError("Escolha uma conta da reserva.");
  const date = addDays(today, -1);
  const category = await q.get<{ id: number }>("SELECT id FROM categories WHERE system_key = 'adjustment_in'");
  await q.run("INSERT INTO transactions (type, description, amount_cents, date, purchase_date, paid, account_id, category_id, reserve_kind) VALUES ('adjustment', 'Rendimento da reserva', ?, ?, ?, 1, ?, ?, 'yield')", [args.amount_cents, date, date, args.account_id, category?.id ?? null]);
  await q.run("UPDATE reserve SET yield_since = max(yield_since, ?) WHERE id = 1", [date]);
}

export async function deleteReserve(q: Q) {
  await q.run("DELETE FROM reserve_accounts");
  await q.run("DELETE FROM reserve");
}
