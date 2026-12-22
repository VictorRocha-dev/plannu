import { beforeEach, describe, expect, it } from "vitest";
import { adjustBalance, createTransaction, deleteTransaction, payInvoice, saveAccount, saveCard, setAccountInTotal, updateTransaction } from "@/server/mutations";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let q: Q;
let account: number;
let card: number;

const balance = async (id: number) =>
  (await q.get<{ b: number }>(
    "SELECT coalesce(sum(CASE WHEN type = 'transfer' THEN (CASE WHEN account_id = ? THEN -amount_cents ELSE amount_cents END) ELSE amount_cents END), 0) AS b FROM transactions WHERE (account_id = ? OR to_account_id = ?) AND paid = 1",
    [id, id, id],
  ))!.b;

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  account = await saveAccount(q, { name: "Itau" });
  card = await saveCard(q, { name: "Itaú - Crédito", limit_cents: 505000, closing_day: 4, due_day: 10, payment_account_id: account });
});

describe("createTransaction", () => {
  it("stores expenses as negative cents on the account", async () => {
    await createTransaction(q, { kind: "expense", description: "Mercado", amount_cents: 1650, date: "2026-12-10", paid: true, origin: { type: "account", id: account }, category_id: null });
    expect(await balance(account)).toBe(-1650);
  });

  it("splits card installments across consecutive invoices keeping the purchase date", async () => {
    await createTransaction(q, {
      kind: "expense",
      description: "Relógio",
      amount_cents: 74600,
      date: "2026-08-21",
      paid: true,
      origin: { type: "card", id: card },
      category_id: null,
      repeat: { mode: "installment", count: 5, periodicity: "monthly" },
    });
    const rows = await q.all<{ amount_cents: number; date: string; purchase_date: string; invoice_month: string; installment_number: number }>("SELECT * FROM transactions ORDER BY installment_number");
    expect(rows.map((r) => r.invoice_month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(rows.map((r) => r.amount_cents)).toEqual([-14920, -14920, -14920, -14920, -14920]);
    expect(rows[4].date).toBe("2026-12-21");
    expect(new Set(rows.map((r) => r.purchase_date))).toEqual(new Set(["2026-08-21"]));
  });

  it("moves money between accounts with one transfer row", async () => {
    const reserve = await saveAccount(q, { name: "Reserva" });
    await createTransaction(q, { kind: "transfer", description: "Guardar", amount_cents: 50000, date: "2026-12-02", paid: true, origin: { type: "account", id: account }, to_account_id: reserve, category_id: null });
    expect(await balance(account)).toBe(-50000);
    expect(await balance(reserve)).toBe(50000);
  });

  it("writes about five years of a fixed monthly expense", async () => {
    await createTransaction(q, { kind: "expense", description: "Garagem", amount_cents: 20000, date: "2026-12-20", paid: false, origin: { type: "account", id: account }, category_id: null, repeat: { mode: "fixed", periodicity: "monthly" } });
    const n = await q.get<{ n: number }>("SELECT count(*) AS n FROM transactions WHERE series_kind = 'fixed'");
    expect(n!.n).toBe(60);
  });

  it("rejects a transfer to the same account", async () => {
    await expect(
      createTransaction(q, { kind: "transfer", description: "x", amount_cents: 100, date: "2026-12-02", paid: true, origin: { type: "account", id: account }, to_account_id: account, category_id: null }),
    ).rejects.toThrow("contas diferentes");
  });
});

describe("series edits", () => {
  it("updates the chosen occurrence and the following ones", async () => {
    const ids = await createTransaction(q, { kind: "expense", description: "Academia", amount_cents: 14990, date: "2026-12-13", paid: false, origin: { type: "account", id: account }, category_id: null, repeat: { mode: "installment", count: 4, periodicity: "monthly" } });
    await updateTransaction(q, ids[2], { amount_cents: 9990 }, "future");
    const rows = await q.all<{ amount_cents: number }>("SELECT amount_cents FROM transactions ORDER BY installment_number");
    expect(rows.map((r) => r.amount_cents)).toEqual([-3749, -3747, -9990, -9990]);
  });

  it("removes the whole series", async () => {
    const ids = await createTransaction(q, { kind: "expense", description: "Teclado", amount_cents: 43410, date: "2026-03-02", paid: true, origin: { type: "card", id: card }, category_id: null, repeat: { mode: "installment", count: 10, periodicity: "monthly" } });
    expect(await deleteTransaction(q, ids[4], "all")).toBe(10);
  });
});

describe("balances", () => {
  it("adjusts the balance to the informed value", async () => {
    await createTransaction(q, { kind: "income", description: "Salário", amount_cents: 400000, date: "2026-12-07", paid: true, origin: { type: "account", id: account }, category_id: null });
    await adjustBalance(q, { account_id: account, target_cents: 38, date: "2026-12-09" });
    expect(await balance(account)).toBe(38);
  });

  it("takes an invoice payment out of the account", async () => {
    await createTransaction(q, { kind: "expense", description: "Revisão", amount_cents: 82500, date: "2026-12-11", paid: true, origin: { type: "card", id: card }, category_id: null });
    await payInvoice(q, { card_id: card, month: "2027-01", account_id: account, amount_cents: 82500, date: "2027-01-10" });
    expect(await balance(account)).toBe(-82500);
  });
});

describe("accounts", () => {
  it("takes an account in and out of the overall total", async () => {
    const inTotal = async () => (await q.get<{ include_in_total: number }>("SELECT include_in_total FROM accounts WHERE id = ?", [account]))!.include_in_total;
    expect(await inTotal()).toBe(1);
    await setAccountInTotal(q, account, false);
    expect(await inTotal()).toBe(0);
    await setAccountInTotal(q, account, true);
    expect(await inTotal()).toBe(1);
  });

  it("rejects an unknown account", async () => {
    await expect(setAccountInTotal(q, 999, false)).rejects.toThrow("Conta não encontrada");
  });
});
