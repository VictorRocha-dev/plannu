import { addDays, type IsoDate } from "@/domain/dates";
import { InputError, setSetting } from "./mutations";
import type { Q } from "./sql";

// Preferências of the Configurações screen and what they need to be shown, as plain functions over a query helper (testable in memory).

export type ListOrder = "asc" | "desc";

export type Preferences = {
  /** Order of the days in Lançamentos. */
  transactionsOrder: ListOrder;
  /** Shows the balance at the end of each day in Lançamentos. */
  dailyBalance: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = { transactionsOrder: "desc", dailyBalance: false };

const ORDER_KEY = "transactions_order";
const DAILY_BALANCE_KEY = "daily_balance";

/** Unknown or missing values fall back to the defaults. */
export async function readPreferences(q: Q): Promise<Preferences> {
  const rows = await q.all<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key IN (?, ?)", [ORDER_KEY, DAILY_BALANCE_KEY]);
  const saved = new Map(rows.map((r) => [r.key, r.value]));
  return { transactionsOrder: saved.get(ORDER_KEY) === "asc" ? "asc" : DEFAULT_PREFERENCES.transactionsOrder, dailyBalance: saved.get(DAILY_BALANCE_KEY) === "1" };
}

export async function savePreferences(q: Q, { transactionsOrder, dailyBalance }: Preferences) {
  if (transactionsOrder !== "asc" && transactionsOrder !== "desc") throw new InputError("Ordenação inválida.");
  await setSetting(q, ORDER_KEY, transactionsOrder);
  await setSetting(q, DAILY_BALANCE_KEY, dailyBalance ? "1" : "0");
}

/**
 * Balance at the end of each day of the period. Same rule as the overview's "Saldo geral": active accounts included in the
 * total, paid rows only. Card purchases only count when the bill is paid; a transfer between two counted accounts is neutral.
 */
export async function dailyBalances(q: Q, start: IsoDate, end: IsoDate): Promise<Record<IsoDate, number>> {
  const rows = await q.all<{ day: IsoDate; delta: number }>(
    `WITH counted AS (SELECT id FROM accounts WHERE archived = 0 AND include_in_total = 1)
     SELECT CASE WHEN date < ? THEN '' ELSE date END AS day,
       sum(CASE WHEN account_id IN (SELECT id FROM counted) THEN (CASE WHEN type = 'transfer' THEN -amount_cents ELSE amount_cents END) ELSE 0 END
         + CASE WHEN type = 'transfer' AND to_account_id IN (SELECT id FROM counted) THEN amount_cents ELSE 0 END) AS delta
     FROM transactions WHERE paid = 1 AND account_id IS NOT NULL AND date <= ? GROUP BY day`,
    [start, end],
  );
  const deltas = new Map(rows.map((r) => [r.day, r.delta]));
  const balances: Record<IsoDate, number> = {};
  let balance = deltas.get("") ?? 0;
  for (let day = start; day <= end; day = addDays(day, 1)) {
    balance += deltas.get(day) ?? 0;
    balances[day] = balance;
  }
  return balances;
}
