// @ts-nocheck -- legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/domain/dates";
import { isBusinessDay } from "@/domain/reserve";
import {
  addMove,
  createInvestment,
  createInvestmentAccount,
  deleteInvestment,
  deleteMove,
  readPortfolio,
  refreshMarket,
  saveInvestmentAccounts,
  updateInvestment,
  type InvestmentInput,
  type InvestmentMoveInput,
  type MoneySide,
} from "@/server/investments";
import type { MarketDataProvider, Quote } from "@/server/market/types";
import { bulkTransactions, createTransaction, deleteAccount, deleteTransaction, InputError, saveAccount, saveCategory, setPaid, updateTransaction, type TransactionPatch } from "@/server/mutations";
import { saveReserve, type ReserveInput } from "@/server/reserve";
import { createDb, migrate, MIGRATIONS, sql, tx, type DB, type Q } from "@/server/sql";

const mocks = vi.hoisted(() => ({ q: null as unknown }));
vi.mock("@/server/db", () => ({ getQ: async () => mocks.q }));
const { listAccounts, monthTotals } = await import("@/server/repo");

/** A Monday. */
const TODAY = "2026-12-14";

let db: DB;
let q: Q;
let checking: number;
let broker: number;
let provider: ReturnType<typeof fakeProvider>;

/** Prices and rates given by each test. Anything else fails: nothing here reaches the network. */
function fakeProvider() {
  const refuse = async (): Promise<never> => {
    throw new Error("Unexpected call");
  };
  return {
    listB3: vi.fn<MarketDataProvider["listB3"]>(refuse),
    searchCrypto: vi.fn<MarketDataProvider["searchCrypto"]>(refuse),
    quote: vi.fn<MarketDataProvider["quote"]>(refuse),
    history: vi.fn<MarketDataProvider["history"]>(refuse),
    rates: vi.fn<MarketDataProvider["rates"]>(refuse),
  };
}

const FROM: MoneySide = { type: "here" };
const account = (id: number): MoneySide => ({ type: "account", id });
const here: MoneySide = { type: "here" };
const before: MoneySide = { type: "before" };

const stock = (symbol = "PETR4", account_id = broker): InvestmentInput => ({ account_id, class: "stock", name: `${symbol} name`, symbol, product: null, terms: null });
const cdb = (account_id = broker): InvestmentInput => ({ account_id, class: "fixed", name: "CDB Banco X", symbol: null, product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } });
const fund = (account_id = broker): InvestmentInput => ({ account_id, class: "fund", name: "Fundo Y", symbol: null, product: null, terms: null });

const buy = (date: string, amount_cents: number, quantity: number | null, side: MoneySide = FROM): InvestmentMoveInput => ({ kind: "buy", date, amount_cents, quantity, side });
const sell = (date: string, amount_cents: number, quantity: number | null, side: MoneySide = FROM, closes = false): InvestmentMoveInput => ({ kind: "sell", date, amount_cents, quantity, side, closes });
const dividend = (date: string, amount_cents: number, side: MoneySide = FROM): InvestmentMoveInput => ({ kind: "dividend", date, amount_cents, quantity: null, side });

const create = (input: InvestmentInput, first: InvestmentMoveInput) => createInvestment(q, input, first, TODAY);
const move = (id: number, input: InvestmentMoveInput) => addMove(q, id, input, TODAY);
const portfolio = async () => (await readPortfolio(q, provider, TODAY))!;
const holding = async (id: number) => (await portfolio()).holdings.find((h) => h.id === id)!;

/** Balances as the account pages show them. */
const balance = async (id: number) => (await listAccounts({ includeArchived: true })).find((a) => a.id === id)!.balance_cents;
const lancamentos = (moveId: number) =>
  q.all<{ id: number; type: string; amount_cents: number; account_id: number | null; to_account_id: number | null; investment_kind: string; paid: number; date: string; category: string | null }>(
    "SELECT t.id, t.type, t.amount_cents, t.account_id, t.to_account_id, t.investment_kind, t.paid, t.date, c.system_key AS category FROM transactions t LEFT JOIN categories c ON c.id = t.category_id WHERE t.investment_move_id = ? ORDER BY t.id",
    [moveId],
  );
const lastMove = async () => (await q.get<{ id: number }>("SELECT max(id) AS id FROM investment_moves"))!.id;

/** The real `tx` on the same connection (see reserve-server.test.ts). */
const inTx = <T>(fn: (q: Q) => Promise<T>) => {
  const transaction = async () => {
    await db.execute("BEGIN IMMEDIATE");
    return { execute: db.execute.bind(db), commit: () => db.execute("COMMIT"), rollback: () => db.execute("ROLLBACK"), close: () => undefined };
  };
  return tx({ transaction } as unknown as DB, fn);
};

const snapshot = async () => ({
  transactions: await q.all("SELECT * FROM transactions ORDER BY id"),
  investments: await q.all("SELECT * FROM investments ORDER BY id"),
  moves: await q.all("SELECT * FROM investment_moves ORDER BY id"),
});

/** One rate a business day, from the window asked. */
const dailyRates = (value: number) => async (_: unknown, from: string, until: string) => {
  const out = [];
  for (let day = from; day <= until; day = addDays(day, 1)) if (isBusinessDay(day)) out.push({ date: day, value });
  return out;
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T15:00:00Z`) });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", () => {
    throw new Error("The tests never use the network");
  });
  db = createDb(":memory:");
  await migrate(db);
  q = sql(db);
  mocks.q = q;
  provider = fakeProvider();
  checking = await saveAccount(q, { name: "Corrente", initial_balance_cents: 1000000 });
  broker = await createInvestmentAccount(q, { name: "Corretora", institution: null, color: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("migration 9", () => {
  it("keeps every row of a database at version 8", async () => {
    const old = createDb(":memory:");
    await old.execute("CREATE TABLE schema_version (version INTEGER NOT NULL)");
    for (const step of MIGRATIONS.slice(0, 8)) await old.executeMultiple(step);
    await old.executeMultiple(`
      INSERT INTO schema_version (version) VALUES (8);
      INSERT INTO accounts (id, name, kind, include_in_total, external_id) VALUES (1, 'Itau', 'checking', 1, 'ext-account-1'), (2, 'XP', 'investment', 0, NULL);
      INSERT INTO cards (id, name, closing_day, due_day, payment_account_id) VALUES (1, 'Nubank', 3, 10, 1);
      INSERT INTO categories (id, name, kind) VALUES (50, 'Mercado', 'expense');
      INSERT INTO tags (id, name) VALUES (1, 'casa');
      INSERT INTO transactions (id, type, description, amount_cents, date, purchase_date, account_id, to_account_id, category_id, notes, reserve_kind) VALUES
        (1, 'expense', 'Mercado', -1000, '2026-12-05', '2026-12-05', 1, NULL, 50, 'nota', NULL),
        (2, 'transfer', 'Guardar', 5000, '2026-12-06', '2026-12-06', 1, 2, NULL, NULL, 'deposit'),
        (3, 'adjustment', 'Ajuste', 700, '2026-12-07', '2026-12-07', 2, NULL, NULL, NULL, NULL);
      INSERT INTO transactions (id, type, description, amount_cents, date, purchase_date, card_id, invoice_month, budget_rule) VALUES (4, 'expense', 'Compra', -2500, '2026-12-08', '2026-12-08', 1, '2027-01', 'free');
      INSERT INTO transaction_tags (transaction_id, tag_id) VALUES (1, 1);
      INSERT INTO attachments (transaction_id, name, mime, size, content) VALUES (1, 'nota.pdf', 'application/pdf', 3, x'010203');
      INSERT INTO appointments (title, date, time) VALUES ('Dentista', '2026-12-20', '09:00');
      INSERT INTO reserve (id, target_cents, cdi_rate, yield_since) VALUES (1, 2500000, 0.14, '2026-12-01');
      INSERT INTO reserve_accounts (account_id) VALUES (2);
      INSERT INTO budget (id, total_cents, since) VALUES (1, 880000, '2026-11');
      INSERT INTO budget_parts (id, name, icon, amount_cents) VALUES (1, 'Dia a dia', 'cart', 200000);
      INSERT INTO settings (key, value) VALUES ('theme', 'dark');`);
    const oldQ = sql(old);
    const tables = (await oldQ.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_version' ORDER BY name")).map((t) => t.name);
    const rows = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await oldQ.all(`SELECT * FROM ${t} ORDER BY rowid`)] as const)));
    const beforeRows = await rows();

    await migrate(old);

    const afterRows = await rows();
    expect(afterRows).toEqual({ ...beforeRows, transactions: beforeRows.transactions.map((row) => ({ ...row, investment_move_id: null, investment_kind: null, import_batch_id: null, import_key: null })) });
    expect(afterRows.transactions).toHaveLength(4);
    expect(await oldQ.get("SELECT version FROM schema_version")).toEqual({ version: MIGRATIONS.length });
    for (const table of ["investment_accounts", "investments", "investment_moves", "market_cache", "market_rates"]) expect(await oldQ.all(`SELECT * FROM ${table}`)).toEqual([]);

    // And investments work on it.
    const xp = await createInvestmentAccount(oldQ, { name: "Nova", institution: null, color: null });
    const id = await createInvestment(oldQ, stock("PETR4", xp), buy("2026-12-10", 10000, 1, account(1)), TODAY);
    expect((await readPortfolio(oldQ, provider, TODAY))!.holdings.map((h) => h.id)).toEqual([id]);
  });
});

describe("money sides", () => {
  it("buys from another account with a transfer", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, account(checking)));
    expect(await lancamentos(await lastMove())).toMatchObject([{ type: "transfer", amount_cents: 300000, account_id: checking, to_account_id: broker, investment_kind: "buy", paid: 1, date: "2026-12-01" }]);
    expect(await balance(checking)).toBe(700000);
    expect(await balance(broker)).toBe(300000);
    expect((await holding(id)).moves[0]).toMatchObject({ kind: "buy", other_account: "Corrente", gain_cents: null });
  });

  it("buys with the money already in the account, posting nothing", async () => {
    await create(stock(), buy("2026-12-01", 300000, 100, here));
    expect(await lancamentos(await lastMove())).toEqual([]);
    await create(stock("VALE3"), buy("2026-12-01", 60000, 10, account(broker)));
    expect(await lancamentos(await lastMove())).toEqual([]);
    expect(await balance(broker)).toBe(0);
  });

  it("grows the account by the cost of what was invested before Plannu", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    expect(await lancamentos(await lastMove())).toMatchObject([{ type: "adjustment", amount_cents: 300000, account_id: broker, investment_kind: "buy", category: "adjustment_in" }]);
    expect(await balance(broker)).toBe(300000);
    expect(await balance(checking)).toBe(1000000);
    expect((await holding(id)).moves[0].other_account).toBeNull();
  });

  it("sells to another account with a transfer and posts the gain in the investment account", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const sold = await move(id, sell("2026-12-02", 140000, 40, account(checking)));
    expect(await lancamentos(sold)).toMatchObject([
      { type: "transfer", amount_cents: 140000, account_id: broker, to_account_id: checking, investment_kind: "sell" },
      { type: "adjustment", amount_cents: 20000, account_id: broker, investment_kind: "gain", category: "adjustment_in", date: "2026-12-02" },
    ]);
    expect(await balance(checking)).toBe(1140000);
    // 300.000 in, 140.000 out, 20.000 of gain: what is left cost 180.000.
    expect(await balance(broker)).toBe(180000);
    expect((await holding(id)).moves[0]).toMatchObject({ kind: "sell", other_account: "Corrente", gain_cents: 20000 });
  });

  it("posts a loss as a negative adjustment", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const sold = await move(id, sell("2026-12-02", 100000, 40, here));
    expect(await lancamentos(sold)).toMatchObject([{ type: "adjustment", amount_cents: -20000, investment_kind: "gain", category: "adjustment_out" }]);
    expect(await balance(broker)).toBe(280000);
  });

  it("posts nothing when a sell breaks even", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    expect(await lancamentos(await move(id, sell("2026-12-02", 120000, 40, here)))).toEqual([]);
  });

  it("pays dividends as income, to another account or to the investment account", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const out = await move(id, dividend("2026-12-02", 1500, account(checking)));
    const kept = await move(id, dividend("2026-12-03", 700, here));
    expect(await lancamentos(out)).toMatchObject([{ type: "income", amount_cents: 1500, account_id: checking, investment_kind: "dividend" }]);
    expect(await lancamentos(kept)).toMatchObject([{ type: "income", amount_cents: 700, account_id: broker, investment_kind: "dividend" }]);
    expect((await holding(id)).moves.slice(0, 2).map((m) => m.other_account)).toEqual(["Corretora", "Corrente"]);
  });

  it("posts nothing for a value informed by hand", async () => {
    const id = await create(fund(), buy("2026-12-01", 100000, null, before));
    const valued = await move(id, { kind: "value", date: "2026-12-10", amount_cents: 120000, quantity: null, side: account(checking) });
    expect(await lancamentos(valued)).toEqual([]);
    expect(await holding(id)).toMatchObject({ cost_cents: 100000, value_cents: 120000, result_cents: 20000, valued_on: "2026-12-10", price_state: "live" });
  });
});

describe("the investment account", () => {
  it("holds the open cost plus the cash left there, through buys, sells and dividends", async () => {
    const totals = await monthTotals("2026-12");
    let cash = 0;
    const expectBalance = async () => {
      const open = (await portfolio()).holdings.reduce((sum, h) => sum + h.cost_cents, 0);
      expect(await balance(broker)).toBe(open + cash);
    };

    const petr = await create(stock("PETR4"), buy("2026-12-01", 300000, 100, account(checking)));
    await expectBalance();
    const vale = await create(stock("VALE3"), buy("2026-12-02", 60000, 10, before));
    await expectBalance();
    // 40 of 100 at R$ 30,00: a gain of R$ 200,00, the money stays.
    await move(petr, sell("2026-12-03", 140000, 40, here));
    cash += 140000;
    await expectBalance();
    // 5 of 10 at R$ 60,00 sold for R$ 250,00: a loss of R$ 50,00.
    await move(vale, sell("2026-12-04", 25000, 5, account(checking)));
    await expectBalance();
    await move(petr, dividend("2026-12-07", 1500, here));
    cash += 1500;
    await expectBalance();
    await create({ ...stock("HGLG11"), class: "fii" }, buy("2026-12-08", 32000, 2, here));
    cash -= 32000;
    await expectBalance();
    await move(vale, dividend("2026-12-08", 700, account(checking)));
    await expectBalance();
    // The last 60 at R$ 30,00 for R$ 1.500,00: a loss of R$ 300,00.
    await move(petr, sell("2026-12-09", 150000, 60, account(checking)));
    await expectBalance();

    expect(await balance(broker)).toBe(171500);
    expect(await balance(checking)).toBe(1000000 - 300000 + 25000 + 700 + 150000);
    const p = await portfolio();
    expect(p.holdings.map((h) => [h.symbol, h.cost_cents, h.realized_cents, h.closed])).toEqual([
      // No price yet: valued by the cost.
      ["HGLG11", 32000, 0, false],
      ["VALE3", 30000, -5000, false],
      ["PETR4", 0, -10000, true],
    ]);
    expect(p).toMatchObject({ cost_cents: 62000, dividends_cents: 2200 });
    // Only the dividends count as income; nothing counts as an expense.
    expect(await monthTotals("2026-12")).toEqual({ income: totals.income + 2200, expense: totals.expense });
  });

  it("deletes a buy only after the sells that came later, and then prices the next sell without it", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, account(checking)));
    const second = await move(id, buy("2026-12-02", 500000, 100, account(checking)));
    const sold = await move(id, sell("2026-12-03", 450000, 100, here));
    // Average of R$ 40,00.
    expect((await lancamentos(sold)).find((t) => t.investment_kind === "gain")?.amount_cents).toBe(50000);
    await expect(deleteMove(q, second)).rejects.toThrow("Exclua antes o resgate de 03/12/2026, que veio depois.");

    await deleteMove(q, sold);
    await deleteMove(q, second);
    const again = await move(id, sell("2026-12-03", 450000, 100, here));

    expect(await lancamentos(second)).toEqual([]);
    // Now the average is R$ 30,00.
    expect((await lancamentos(again)).find((t) => t.investment_kind === "gain")?.amount_cents).toBe(150000);
    expect(await balance(broker)).toBe(300000 + 150000);
    expect(await balance(broker)).toBe((await holding(id)).cost_cents + 450000);
  });

  it("refuses a buy dated before the latest sell and keeps the gain posted", async () => {
    const id = await create(stock(), buy("2026-12-02", 500000, 100, before));
    const sold = await move(id, sell("2026-12-03", 450000, 100, here));
    expect((await lancamentos(sold)).find((t) => t.investment_kind === "gain")?.amount_cents).toBe(-50000);
    const kept = await snapshot();
    await expect(inTx((t) => addMove(t, id, buy("2026-12-01", 300000, 100, before), TODAY))).rejects.toThrow("Já existe um resgate em 03/12/2026. Registre a partir dessa data.");
    expect(await snapshot()).toEqual(kept);
    // On the day of the sell it comes after it.
    await move(id, buy("2026-12-03", 300000, 100, before));
    expect((await lancamentos(sold)).find((t) => t.investment_kind === "gain")?.amount_cents).toBe(-50000);
    expect(await holding(id)).toMatchObject({ quantity: 100, cost_cents: 300000, realized_cents: -50000 });
  });

  it("removes the lançamentos of a deleted sell", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const sold = await move(id, sell("2026-12-03", 140000, 40, account(checking)));
    await deleteMove(q, sold);
    expect(await lancamentos(sold)).toEqual([]);
    expect(await balance(broker)).toBe(300000);
    expect(await balance(checking)).toBe(1000000);
  });

  it("refuses to delete the only buy", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const [{ id: first }] = await q.all<{ id: number }>("SELECT id FROM investment_moves WHERE investment_id = ?", [id]);
    await expect(deleteMove(q, first)).rejects.toThrow("Esta é a única aplicação. Para desfazer, exclua o investimento.");
    await move(id, dividend("2026-12-02", 100, here));
    await expect(deleteMove(q, first)).rejects.toThrow(InputError);
    await expect(deleteMove(q, 999)).rejects.toThrow("Movimento não encontrado.");
  });

  it("keeps everything when deleting a buy or a sell would change a later sell", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    const second = await move(id, buy("2026-12-02", 300000, 100, account(checking)));
    const first = await move(id, sell("2026-12-03", 150000, 50, here));
    await move(id, sell("2026-12-03", 300000, 100, here));
    const dividendMove = await move(id, dividend("2026-12-02", 100, here));
    const kept = await snapshot();
    await expect(inTx((t) => deleteMove(t, second))).rejects.toThrow("Exclua antes o resgate de 03/12/2026, que veio depois.");
    // The same day counts: the second sell was typed after it.
    await expect(inTx((t) => deleteMove(t, first))).rejects.toThrow("Exclua antes o resgate de 03/12/2026, que veio depois.");
    expect(await snapshot()).toEqual(kept);
    // A dividend changes no sell.
    await deleteMove(q, dividendMove);
    expect(await lancamentos(dividendMove)).toEqual([]);
  });

  it("fixes the cost of a sell when it is registered", async () => {
    // Before the Banco Central answered: 13,65% a year over December 1-4 and 7-10.
    const id = await create(cdb(), buy("2026-12-01", 100000, null, account(checking)));
    const sold = await move(id, sell("2026-12-11", 50000, null, account(checking)));
    const costOut = Math.round((100000 * 50000) / (100000 * 1.1365 ** (8 / 252)));
    expect(await q.get("SELECT cost_out_cents FROM investment_moves WHERE id = ?", [sold])).toEqual({ cost_out_cents: costOut });
    const [gain] = (await lancamentos(sold)).filter((t) => t.investment_kind === "gain");
    expect(gain.amount_cents).toBe(50000 - costOut);

    provider.rates.mockImplementation(dailyRates(0.0004));
    await refreshMarket(q, provider, TODAY);
    await move(id, dividend("2026-12-14", 100, here));

    expect(await q.get("SELECT cost_out_cents FROM investment_moves WHERE id = ?", [sold])).toEqual({ cost_out_cents: costOut });
    expect((await lancamentos(sold)).filter((t) => t.investment_kind === "gain")).toEqual([gain]);
    expect(await holding(id)).toMatchObject({ cost_cents: 100000 - costOut, realized_cents: 50000 - costOut });
    expect((await holding(id)).moves.find((m) => m.id === sold)!.gain_cents).toBe(50000 - costOut);
  });

  it("goes back to the balances of before when the investment is deleted", async () => {
    const balances = [await balance(checking), await balance(broker)];
    const totals = await monthTotals("2026-12");
    const id = await create(stock(), buy("2026-12-01", 300000, 100, account(checking)));
    await move(id, buy("2026-12-02", 10000, 1, before));
    await move(id, sell("2026-12-03", 200000, 50, account(checking)));
    await move(id, sell("2026-12-04", 10000, 10, here));
    await move(id, dividend("2026-12-05", 900, account(checking)));
    await move(id, dividend("2026-12-05", 100, here));

    await deleteInvestment(q, id);

    expect([await balance(checking), await balance(broker)]).toEqual(balances);
    expect(await monthTotals("2026-12")).toEqual(totals);
    expect(await q.all("SELECT * FROM transactions WHERE investment_move_id IS NOT NULL")).toEqual([]);
    expect(await q.all("SELECT * FROM investment_moves")).toEqual([]);
    expect((await portfolio()).holdings).toEqual([]);
    await expect(deleteInvestment(q, id)).rejects.toThrow("Investimento não encontrado.");
  });

  it("keeps matching the open cost after the rates of a partial redemption are published", async () => {
    // Created before the Banco Central answered: the redemption is estimated with 13,65% a year.
    const id = await create(cdb(), buy("2026-12-01", 100000, null, account(checking)));
    await move(id, sell("2026-12-11", 50000, null, account(checking)));
    expect(await balance(broker)).toBe((await holding(id)).cost_cents);

    provider.rates.mockImplementation(dailyRates(0.0004));
    await refreshMarket(q, provider, TODAY);

    expect(await balance(broker)).toBe((await holding(id)).cost_cents);
  });

  it("still reads the portfolio when the published rates leave less than an old redemption took", async () => {
    // Estimated at 13,65% a year, R$ 1.003,00 leaves a little behind, which a second redemption takes.
    const id = await create(cdb(), buy("2026-12-01", 100000, null, account(checking)));
    await move(id, sell("2026-12-10", 100300, null, account(checking)));
    await move(id, sell("2026-12-11", 50, null, account(checking)));

    provider.rates.mockImplementation(dailyRates(0.0003));
    await refreshMarket(q, provider, TODAY);

    await expect(readPortfolio(q, provider, TODAY)).resolves.not.toBeNull();
    // What is left in the account is still the cost not taken out.
    expect(await balance(broker)).toBe((await holding(id)).cost_cents);
  });
});

describe("createInvestment", () => {
  it("adds one more buy to a paper already held in the same account", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    expect(await create({ ...stock(), name: "Another name" }, buy("2026-12-02", 180000, 50, before))).toBe(id);
    expect(await holding(id)).toMatchObject({ name: "PETR4 name", quantity: 150, cost_cents: 480000, average_price: 32 });
    expect((await portfolio()).holdings).toHaveLength(1);
  });

  it("keeps apart the same paper in another account, another class, and every renda fixa", async () => {
    const other = await createInvestmentAccount(q, { name: "Outra", institution: null, color: null });
    const ids = [
      await create(stock(), buy("2026-12-01", 1000, 1, before)),
      await create(stock("PETR4", other), buy("2026-12-01", 1000, 1, before)),
      await create({ ...stock("PETR4"), class: "bdr" }, buy("2026-12-01", 1000, 1, before)),
      await create(cdb(), buy("2026-12-01", 1000, null, before)),
      await create(cdb(), buy("2026-12-01", 1000, null, before)),
    ];
    expect(new Set(ids).size).toBe(5);
  });

  it("merges into a closed one, which opens again", async () => {
    const id = await create(stock(), buy("2026-12-01", 300000, 100, before));
    await move(id, sell("2026-12-02", 350000, 100, here));
    expect((await holding(id)).closed).toBe(true);
    expect(await create(stock(), buy("2026-12-03", 80000, 20, here))).toBe(id);
    expect(await holding(id)).toMatchObject({ closed: false, quantity: 20, cost_cents: 80000, realized_cents: 50000 });
  });

  it("drops the symbol and the terms that do not belong to the class", async () => {
    const id = await create({ ...cdb(), symbol: "XYZ" }, buy("2026-12-01", 1000, null, before));
    const etf = await create({ ...stock("BOVA11"), class: "etf", product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } }, buy("2026-12-01", 1000, 1, before));
    expect(await q.all("SELECT id, symbol, product, index_kind, rate FROM investments ORDER BY id")).toEqual([
      { id, symbol: null, product: "cdb", index_kind: "cdi", rate: 1 },
      { id: etf, symbol: "BOVA11", product: null, index_kind: null, rate: null },
    ]);
  });

  const invalid: [string, () => [InvestmentInput, InvestmentMoveInput], string][] = [
    ["an unknown class", () => [{ ...stock(), class: "bond" as never }, buy("2026-12-01", 1000, 1)], "Tipo de investimento inválido."],
    ["no name", () => [{ ...stock(), name: "  " }, buy("2026-12-01", 1000, 1)], "Informe o nome do investimento."],
    ["a paper with no symbol", () => [{ ...stock(), symbol: null }, buy("2026-12-01", 1000, 1)], "Escolha o investimento na busca."],
    ["a symbol in lower case", () => [stock("petr4"), buy("2026-12-01", 1000, 1)], "Escolha o investimento na busca."],
    ["renda fixa with no terms", () => [{ ...cdb(), terms: null }, buy("2026-12-01", 1000, null)], "Informe quanto ele rende."],
    ["an unknown index", () => [{ ...cdb(), terms: { index: "tr" as never, rate: 1, maturity: null } }, buy("2026-12-01", 1000, null)], "Rendimento inválido."],
    ["more than 500% of the CDI", () => [{ ...cdb(), terms: { index: "cdi", rate: 5.01, maturity: null } }, buy("2026-12-01", 1000, null)], "Informe um percentual entre 0% e 500%."],
    ["a negative share", () => [{ ...cdb(), terms: { index: "selic", rate: -0.1, maturity: null } }, buy("2026-12-01", 1000, null)], "Informe um percentual entre 0% e 500%."],
    ["more than 100% a year", () => [{ ...cdb(), terms: { index: "prefixed", rate: 1.01, maturity: null } }, buy("2026-12-01", 1000, null)], "Informe uma taxa entre 0% e 100% ao ano."],
    ["a rate that is not a number", () => [{ ...cdb(), terms: { index: "ipca", rate: NaN, maturity: null } }, buy("2026-12-01", 1000, null)], "Informe uma taxa entre 0% e 100% ao ano."],
    ["a maturity that does not exist", () => [{ ...cdb(), terms: { index: "cdi", rate: 1, maturity: "2027-02-30" } }, buy("2026-12-01", 1000, null)], "Informe um vencimento válido."],
    ["an unknown product", () => [{ ...cdb(), product: "cri" as never }, buy("2026-12-01", 1000, null)], "Tipo de renda fixa inválido."],
    ["a first move that is not a buy", () => [stock(), dividend("2026-12-01", 1000)], "Comece pelo valor investido."],
    ["an account that is not for investments", () => [stock("PETR4", checking), buy("2026-12-01", 1000, 1)], "Escolha uma conta de investimentos."],
    ["a date after today", () => [stock(), buy("2026-12-15", 1000, 1)], "Escolha uma data até hoje."],
    ["a day that does not exist", () => [stock(), buy("2026-02-31", 1000, 1)], "Informe uma data válida."],
    ["a date in another format", () => [stock(), buy("01/12/2026", 1000, 1)], "Informe uma data válida."],
    ["a date before 1995", () => [stock(), buy("1994-12-31", 1000, 1)], "Escolha uma data a partir de 1995."],
    ["no amount", () => [stock(), buy("2026-12-01", 0, 1)], "Informe o valor."],
    ["a negative amount", () => [stock(), buy("2026-12-01", -100, 1)], "Informe o valor."],
    ["a fraction of a cent", () => [stock(), buy("2026-12-01", 100.5, 1)], "Informe o valor."],
    ["no quantity", () => [stock(), buy("2026-12-01", 1000, null)], "Informe a quantidade."],
    ["a quantity that rounds to zero", () => [stock(), buy("2026-12-01", 1000, 0.000000001)], "Informe a quantidade."],
    ["a negative quantity", () => [stock(), buy("2026-12-01", 1000, -1)], "Informe a quantidade."],
    ["an account that does not exist", () => [stock(), buy("2026-12-01", 1000, 1, account(999))], "Conta não encontrada."],
  ];

  it.each(invalid)("refuses %s and saves nothing", async (_, input, message) => {
    const kept = await snapshot();
    const [details, first] = input();
    await expect(inTx((t) => createInvestment(t, details, first, TODAY))).rejects.toThrow(message);
    expect(await snapshot()).toEqual(kept);
  });
});

describe("addMove", () => {
  let id: number;
  beforeEach(async () => {
    id = await create(stock(), buy("2026-12-02", 300000, 100, before));
  });

  it.each<[string, InvestmentMoveInput, string]>([
    ["a sell before the buy", sell("2026-12-01", 1000, 1, here), "Nessa data não havia nada investido para resgatar."],
    ["a sell of more than there is", sell("2026-12-03", 1000, 101, here), "A quantidade é maior do que a que você tinha nessa data."],
    ["a sell with the money going nowhere", sell("2026-12-03", 1000, 1, before), "Escolha para onde vai o dinheiro."],
    ["a dividend with the money going nowhere", dividend("2026-12-03", 1000, before), "Escolha para onde vai o dinheiro."],
    ["a value for a paper", { kind: "value", date: "2026-12-03", amount_cents: 1000, quantity: null, side: here }, "Este investimento já acompanha o preço do mercado."],
    ["an unknown kind", { kind: "split" as never, date: "2026-12-03", amount_cents: 1000, quantity: 1, side: here }, "Movimento inválido."],
  ])("refuses %s and saves nothing", async (_, input, message) => {
    const kept = await snapshot();
    await expect(inTx((t) => addMove(t, id, input, TODAY))).rejects.toThrow(message);
    expect(await snapshot()).toEqual(kept);
  });

  it("refuses a sell dated before the latest sell, and one of more than is left after it", async () => {
    await move(id, sell("2026-12-10", 200000, 60, here));
    const kept = await snapshot();
    await expect(inTx((t) => addMove(t, id, sell("2026-12-05", 1000, 1, here), TODAY))).rejects.toThrow("Já existe um resgate em 10/12/2026. Registre a partir dessa data.");
    await expect(inTx((t) => addMove(t, id, sell("2026-12-10", 1000, 41, here), TODAY))).rejects.toThrow("A quantidade é maior do que a que você tinha nessa data.");
    expect(await snapshot()).toEqual(kept);
    // Dividends and values are not trades: any date before is fine.
    await move(id, dividend("2026-12-05", 100, here));
  });

  it("refuses an investment that does not exist", async () => {
    await expect(move(999, dividend("2026-12-03", 1000, here))).rejects.toThrow("Investimento não encontrado.");
  });

  it("takes a value of zero for a fund, and a move on today", async () => {
    const f = await create(fund(), buy("2026-12-01", 100000, null, before));
    await move(f, { kind: "value", date: TODAY, amount_cents: 0, quantity: null, side: here });
    expect(await holding(f)).toMatchObject({ value_cents: 0, cost_cents: 100000, result_cents: -100000 });
  });

  it("sells everything that is left when it closes", async () => {
    const f = await create(cdb(), buy("2026-12-01", 100000, null, account(checking)));
    await move(f, sell("2026-12-11", 50000, null, account(checking), true));
    expect(await holding(f)).toMatchObject({ closed: true, cost_cents: 0, realized_cents: -50000 });
    expect(await balance(broker)).toBe(300000);
  });

  it("keeps 8 decimals of a coin", async () => {
    const coin = await create({ ...stock("BTC"), class: "crypto" }, buy("2026-12-01", 60000, 0.123456789, before));
    expect(await q.get("SELECT quantity FROM investment_moves WHERE id = ?", [await lastMove()])).toEqual({ quantity: 0.12345679 });
    await move(coin, sell("2026-12-02", 70000, 0.12345679, here));
    expect(await holding(coin)).toMatchObject({ closed: true, quantity: 0 });
  });
});

describe("updateInvestment", () => {
  it("changes the name and the yield, and leaves the gains already posted", async () => {
    const id = await create(cdb(), buy("2026-12-01", 100000, null, before));
    const sold = await move(id, sell("2026-12-11", 50000, null, here));
    const gains = await q.all("SELECT * FROM transactions WHERE investment_kind = 'gain'");
    expect(gains).toHaveLength(1);
    const { cost_cents } = await holding(id);
    await updateInvestment(q, id, { name: " CDB novo ", product: "lci", terms: { index: "prefixed", rate: 0, maturity: null } });
    expect(await q.all("SELECT * FROM transactions WHERE investment_kind = 'gain'")).toEqual(gains);
    expect((await holding(id)).moves.find((m) => m.id === sold)!.gain_cents).toBe(gains[0].amount_cents);
    // The cost left stays; at 0% what is left is worth what it cost.
    expect(await holding(id)).toMatchObject({ name: "CDB novo", product: "lci", terms: { index: "prefixed", rate: 0, maturity: null }, cost_cents, value_cents: 50000 });
  });

  it("keeps the class and the symbol, and checks the rest", async () => {
    const id = await create(stock(), buy("2026-12-01", 1000, 1, before));
    await updateInvestment(q, id, { name: "Petrobras", product: "cdb", terms: { index: "cdi", rate: 1, maturity: null } });
    expect(await holding(id)).toMatchObject({ name: "Petrobras", class: "stock", symbol: "PETR4", product: null, terms: null });
    await expect(updateInvestment(q, id, { name: " ", product: null, terms: null })).rejects.toThrow("Informe o nome do investimento.");
    await expect(updateInvestment(q, 999, { name: "X", product: null, terms: null })).rejects.toThrow("Investimento não encontrado.");
    const fixed = await create(cdb(), buy("2026-12-01", 1000, null, before));
    await expect(updateInvestment(q, fixed, { name: "X", product: null, terms: null })).rejects.toThrow("Informe quanto ele rende.");
  });
});

describe("investment accounts", () => {
  const reservePlan = (account_ids: number[]): ReserveInput => ({
    target_cents: 2500000,
    extra_cents: 0,
    account_ids,
    yield_kind: "cdi",
    cdi_share: 1,
    cdi_rate: 0.1365,
    fixed_rate: 0,
    plan_mode: "monthly",
    monthly_cents: 0,
    target_month: null,
    milestones: null,
  });

  it("opens the account out of the Saldo Geral", async () => {
    expect(await q.get("SELECT kind, include_in_total FROM accounts WHERE id = ?", [broker])).toEqual({ kind: "investment", include_in_total: 0 });
    expect((await portfolio()).accounts).toMatchObject([{ id: broker, name: "Corretora", balance_cents: 0 }]);
  });

  it("replaces the list, refusing an empty one, one that does not exist and one of the reserve", async () => {
    const other = await saveAccount(q, { name: "Outra" });
    await saveInvestmentAccounts(q, [other, broker, other]);
    expect((await portfolio()).accounts.map((a) => a.id).sort()).toEqual([broker, other].sort());
    await expect(saveInvestmentAccounts(q, [])).rejects.toThrow("Escolha pelo menos uma conta.");
    await expect(saveInvestmentAccounts(q, [999])).rejects.toThrow("Conta não encontrada.");
    await saveReserve(q, reservePlan([checking]), TODAY);
    await expect(saveInvestmentAccounts(q, [broker, checking])).rejects.toThrow("Esta conta é da sua reserva. Escolha outra para os investimentos.");
  });

  it("keeps an account that has investments", async () => {
    await create(stock(), buy("2026-12-01", 1000, 1, before));
    const other = await saveAccount(q, { name: "Outra" });
    await expect(saveInvestmentAccounts(q, [other])).rejects.toThrow("A conta Corretora tem investimentos e precisa continuar na lista.");
  });

  it("does not let the reserve take an account of investments", async () => {
    // The same money would count twice, as saveInvestmentAccounts says the other way around.
    await expect(saveReserve(q, reservePlan([broker]), TODAY)).rejects.toThrow(InputError);
  });

  it("is null with no account and no investment", async () => {
    const empty = createDb(":memory:");
    await migrate(empty);
    expect(await readPortfolio(sql(empty), provider, TODAY)).toBeNull();
  });
});

describe("readPortfolio", () => {
  const quote = (price: number, previous: number | null = null): Quote => ({ price, previous, at: "2026-12-14T15:00:00.000Z" });

  it("values papers by the price, falls back to the cost without one, and says how old it is", async () => {
    const petr = await create(stock("PETR4"), buy("2026-12-01", 300000, 100, before));
    const vale = await create(stock("VALE3"), buy("2026-12-01", 50000, 10, before));
    provider.quote.mockImplementation(async (_, symbol) => {
      if (symbol === "PETR4") return quote(38.5, 38);
      throw new Error("404");
    });
    await refreshMarket(q, provider, TODAY);

    expect(await holding(petr)).toMatchObject({ value_cents: 385000, result_cents: 85000, day_cents: 5000, price: 38.5, price_state: "live", average_price: 30 });
    expect(await holding(vale)).toMatchObject({ value_cents: 50000, result_cents: 0, day_cents: null, price: null, price_state: "none" });
    expect(await portfolio()).toMatchObject({ value_cents: 435000, cost_cents: 350000, result_cents: 85000, day_cents: 5000 });

    vi.setSystemTime(Date.now() + 60 * 60_000);
    expect(await holding(petr)).toMatchObject({ value_cents: 385000, price_state: "old" });
  });

  it("puts the open ones first by value, then the closed ones, which count only for dividends", async () => {
    const small = await create(fund(), buy("2026-12-01", 10000, null, before));
    const big = await create({ ...fund(), name: "Big" }, buy("2026-12-01", 90000, null, before));
    const gone = await create(stock(), buy("2026-12-01", 300000, 100, before));
    await move(gone, dividend("2026-12-02", 500, here));
    await move(gone, sell("2026-12-03", 310000, 100, here));
    const p = await portfolio();
    expect(p.holdings.map((h) => h.id)).toEqual([big, small, gone]);
    expect(p).toMatchObject({ value_cents: 100000, cost_cents: 100000, result_cents: 0, dividends_cents: 500, day_cents: null });
    expect((await holding(gone)).moves.map((m) => [m.kind, m.gain_cents])).toEqual([
      ["sell", 10000],
      ["dividend", null],
      ["buy", null],
    ]);
  });

  it("grows renda fixa with the rates stored and asks only for the series it needs", async () => {
    await create(cdb(), buy("2026-12-01", 100000, null, before));
    await create({ ...cdb(), terms: { index: "prefixed", rate: 0.1, maturity: null } }, buy("2026-11-02", 100000, null, before));
    provider.rates.mockImplementation(dailyRates(0.0005));
    await refreshMarket(q, provider, TODAY);
    expect(provider.rates.mock.calls).toEqual([["cdi", "2026-10-31", TODAY]]);
    // December 1-4 and 7-11: 9 business days.
    expect((await portfolio()).holdings.find((h) => h.terms?.index === "cdi")!.value_cents).toBe(Math.round(100000 * 1.0005 ** 9));
  });

  it("never fails because of the providers", async () => {
    await create(stock(), buy("2026-12-01", 1000, 1, before));
    await create(cdb(), buy("2026-12-01", 1000, null, before));
    await expect(refreshMarket(q, provider, TODAY)).resolves.toBeUndefined();
    expect((await portfolio()).holdings).toHaveLength(2);
  });
});

describe("lançamentos of a move", () => {
  let id: number;
  let buyTransfer: number;
  let gain: number;
  let income: number;
  let other: number;

  beforeEach(async () => {
    id = await create(stock(), buy("2026-12-01", 300000, 100, account(checking)));
    [{ id: buyTransfer }] = await lancamentos(await lastMove());
    const sold = await move(id, sell("2026-12-02", 140000, 40, here));
    [{ id: income }] = await lancamentos(await move(id, dividend("2026-12-03", 1500, account(checking))));
    [{ id: gain }] = await lancamentos(sold);
    [other] = await createTransaction(q, { kind: "expense", description: "Mercado", amount_cents: 5000, date: "2026-12-05", paid: true, origin: { type: "account", id: checking }, category_id: null });
  });

  const REFUSED = "Este lançamento veio de Investimentos. Altere ou exclua por lá.";

  it("cannot be deleted one by one, and a bulk delete leaves them out", async () => {
    for (const t of [buyTransfer, gain, income]) await expect(deleteTransaction(q, t)).rejects.toThrow(REFUSED);
    await inTx((t) => bulkTransactions(t, [other, income], "delete"));
    expect(await q.all("SELECT id FROM transactions WHERE id IN (?, ?) ORDER BY id", [other, income])).toEqual([{ id: income }]);
  });

  it("cannot be marked unpaid, and a bulk change leaves them out", async () => {
    await expect(setPaid(q, buyTransfer, false)).rejects.toThrow(REFUSED);
    await inTx((t) => bulkTransactions(t, [other, gain], "unpaid"));
    expect(await q.all("SELECT id, paid FROM transactions WHERE id IN (?, ?) ORDER BY id", [other, gain])).toEqual(
      [{ id: other, paid: 0 }, { id: gain, paid: 1 }].sort((a, b) => a.id - b.id),
    );
  });

  it.each<[string, (ids: { buyTransfer: number; gain: number }) => [number, TransactionPatch]]>([
    ["the amount", ({ buyTransfer }) => [buyTransfer, { amount_cents: 300001 }]],
    ["the amount of a gain", ({ gain }) => [gain, { amount_cents: 1 }]],
    ["the date", ({ buyTransfer }) => [buyTransfer, { date: "2026-12-02" }]],
    ["the paid mark", ({ gain }) => [gain, { paid: false }]],
    ["the account", ({ gain }) => [gain, { origin: { type: "account", id: checking } }]],
    ["the account to a card", ({ gain }) => [gain, { origin: { type: "card", id: 1 } }]],
    ["the destination", ({ buyTransfer }) => [buyTransfer, { to_account_id: checking }]],
  ])("cannot have %s changed", async (_, pick) => {
    const [target, patch] = pick({ buyTransfer, gain });
    const kept = await snapshot();
    await expect(updateTransaction(q, target, patch)).rejects.toThrow(REFUSED);
    expect(await snapshot()).toEqual(kept);
  });

  it("takes a new name, notes, tags and category, also when the form sends every field unchanged", async () => {
    const category = await saveCategory(q, { name: "Corretagem", kind: "income", color: "123456", icon: "money" });
    const formPatch = (row: { amount_cents: number; date: string; paid: number; account_id: number | null; to_account_id: number | null }): TransactionPatch => ({
      description: "Renamed",
      amount_cents: Math.abs(row.amount_cents),
      date: row.date,
      paid: row.paid === 1,
      origin: { type: "account", id: row.account_id! },
      to_account_id: row.to_account_id,
      category_id: row.to_account_id ? null : category,
      budget: undefined,
      notes: "nota",
      tag_ids: [],
      new_tags: ["corretora"],
      invoice_month: undefined,
    });
    const read = (t: number) => q.get<{ amount_cents: number; date: string; paid: number; account_id: number | null; to_account_id: number | null }>("SELECT amount_cents, date, paid, account_id, to_account_id FROM transactions WHERE id = ?", [t]);
    for (const t of [buyTransfer, gain, income]) {
      const row = (await read(t))!;
      await updateTransaction(q, t, formPatch(row), "one");
      expect(await read(t)).toEqual(row);
    }
    expect(await q.all("SELECT description, notes, category_id, (SELECT count(*) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tags FROM transactions t WHERE id IN (?, ?, ?) ORDER BY id", [buyTransfer, gain, income])).toEqual([
      { description: "Renamed", notes: "nota", category_id: null, tags: 1 },
      { description: "Renamed", notes: "nota", category_id: category, tags: 1 },
      { description: "Renamed", notes: "nota", category_id: category, tags: 1 },
    ]);
    await bulkTransactions(q, [income], { category_id: null });
    expect(await q.get("SELECT category_id FROM transactions WHERE id = ?", [income])).toEqual({ category_id: null });
  });

  it("keeps the edits of a Resultado when other moves are added", async () => {
    await updateTransaction(q, gain, { description: "Resultado PETR4 (nota 123)", notes: "nota de corretagem", new_tags: ["corretora"] });
    await move(id, dividend("2026-12-04", 100, here));
    await move(id, buy("2026-12-05", 1000, 1, here));
    await move(id, sell("2026-12-06", 2000, 1, here));
    expect(await q.all("SELECT id, description, notes, (SELECT count(*) FROM transaction_tags tt WHERE tt.transaction_id = t.id) AS tags FROM transactions t WHERE investment_kind = 'gain' ORDER BY id")).toEqual([
      { id: gain, description: "Resultado PETR4 (nota 123)", notes: "nota de corretagem", tags: 1 },
      { id: expect.any(Number), description: "Resultado: PETR4", notes: null, tags: 0 },
    ]);
  });
});

describe("deleteAccount", () => {
  it("refuses an account with investments, even with no lançamento", async () => {
    await create(stock(), buy("2026-12-01", 1000, 1, here));
    await expect(deleteAccount(q, broker)).rejects.toThrow("Esta conta tem investimentos. Arquive em vez de excluir.");
  });

  it("refuses the other side of a move", async () => {
    await create(stock(), buy("2026-12-01", 1000, 1, account(checking)));
    await expect(deleteAccount(q, checking)).rejects.toThrow("Esta conta tem lançamentos. Arquive em vez de excluir.");
  });

  it("deletes an empty investment account and takes it off the list", async () => {
    await deleteAccount(q, broker);
    expect(await q.all("SELECT * FROM investment_accounts")).toEqual([]);
    expect(await q.get("SELECT 1 FROM accounts WHERE id = ?", [broker])).toBeUndefined();
  });
});
