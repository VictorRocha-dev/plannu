import { beforeEach, describe, expect, it } from "vitest";
import { archiveAccount, createTransaction, payInvoice, saveAccount, saveCard, setAccountInTotal, setSetting } from "@/server/mutations";
import { dailyBalances, DEFAULT_PREFERENCES, readPreferences, savePreferences, type ListOrder } from "@/server/preferences";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let q: Q;

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
});

describe("preferences", () => {
  it("starts with newest first and no daily balance", async () => {
    expect(await readPreferences(q)).toEqual({ transactionsOrder: "desc", dailyBalance: false });
  });

  it("saves and overwrites", async () => {
    await savePreferences(q, { transactionsOrder: "asc", dailyBalance: true });
    expect(await readPreferences(q)).toEqual({ transactionsOrder: "asc", dailyBalance: true });
    await savePreferences(q, DEFAULT_PREFERENCES);
    expect(await readPreferences(q)).toEqual(DEFAULT_PREFERENCES);
  });

  it("rejects an unknown order and falls back when the stored value is unknown", async () => {
    await expect(savePreferences(q, { transactionsOrder: "random" as ListOrder, dailyBalance: true })).rejects.toThrow("Ordenação inválida.");
    await setSetting(q, "transactions_order", "random");
    expect(await readPreferences(q)).toEqual(DEFAULT_PREFERENCES);
  });
});

describe("dailyBalances", () => {
  let checking: number;
  let reserve: number;
  const add = (kind: "expense" | "income", amount_cents: number, date: string, options: { paid?: boolean; account?: number; card?: number } = {}) =>
    createTransaction(q, {
      kind, description: "Row", amount_cents, date, paid: options.paid ?? true, category_id: null,
      origin: options.card ? { type: "card", id: options.card } : { type: "account", id: options.account ?? checking },
    });
  const transfer = (from: number, to: number, amount_cents: number, date: string) =>
    createTransaction(q, { kind: "transfer", description: "Row", amount_cents, date, paid: true, origin: { type: "account", id: from }, to_account_id: to, category_id: null });

  beforeEach(async () => {
    checking = await saveAccount(q, { name: "Checking" });
    reserve = await saveAccount(q, { name: "Reserve", include_in_total: false });
  });

  it("carries the balance from before the period and through days without movement", async () => {
    await add("income", 100000, "2026-11-20");
    await add("expense", 3000, "2026-12-02");
    await add("expense", 2000, "2026-12-02");
    await add("income", 1000, "2026-12-04");
    await add("income", 99999, "2026-12-06");
    expect(await dailyBalances(q, "2026-12-01", "2026-12-05")).toEqual({ "2026-12-01": 100000, "2026-12-02": 95000, "2026-12-03": 95000, "2026-12-04": 96000, "2026-12-05": 96000 });
  });

  it("ignores unpaid rows, accounts out of the total and archived accounts", async () => {
    const archived = await saveAccount(q, { name: "Old" });
    await add("income", 5000, "2026-12-01", { account: archived });
    await archiveAccount(q, archived, true);
    await add("income", 7000, "2026-12-01", { account: reserve });
    await add("expense", 300, "2026-12-01", { paid: false });
    await add("income", 1000, "2026-12-01");
    expect(await dailyBalances(q, "2026-12-01", "2026-12-01")).toEqual({ "2026-12-01": 1000 });
  });

  it("counts a transfer only when it crosses the total", async () => {
    await add("income", 10000, "2026-12-01");
    await transfer(checking, reserve, 4000, "2026-12-02");
    await transfer(reserve, checking, 1500, "2026-12-03");
    expect(await dailyBalances(q, "2026-12-01", "2026-12-03")).toEqual({ "2026-12-01": 10000, "2026-12-02": 6000, "2026-12-03": 7500 });
    await setAccountInTotal(q, reserve, true);
    expect(await dailyBalances(q, "2026-12-01", "2026-12-03")).toEqual({ "2026-12-01": 10000, "2026-12-02": 10000, "2026-12-03": 10000 });
  });

  it("counts a card purchase when its bill is paid", async () => {
    const card = await saveCard(q, { name: "Card", limit_cents: 100000, closing_day: 4, due_day: 10, payment_account_id: checking });
    await add("expense", 2500, "2026-12-01", { card });
    await payInvoice(q, { card_id: card, month: "2026-12", account_id: checking, amount_cents: 2500, date: "2026-12-03" });
    expect(await dailyBalances(q, "2026-12-01", "2026-12-03")).toEqual({ "2026-12-01": 0, "2026-12-02": 0, "2026-12-03": -2500 });
  });

  it("matches the account balance at the end of the month, adjustments included", async () => {
    const opened = await saveAccount(q, { name: "Opened", initial_balance_cents: -4200 });
    const { date } = (await q.get<{ date: string }>("SELECT date FROM transactions WHERE account_id = ?", [opened]))!;
    expect(await dailyBalances(q, date, date)).toEqual({ [date]: -4200 });
  });
});
