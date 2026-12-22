import { beforeEach, describe, expect, it } from "vitest";
import { categorySection, flowRows, periodsFor, reportKindOf, sectionSeries, tagSection, type ReportBasis } from "@/domain/reports";
import { donutSlice, smoothPath } from "@/features/reports/chartMath";
import { seriesCsv } from "@/features/reports/csv";
import { parseReportQuery, reportHref } from "@/features/reports/query";
import { createTransaction, payInvoice, saveAccount, saveCard } from "@/server/mutations";
import { listCategories, listTags } from "@/server/repo";
import { cashFlow, reportRows, type ReportRowsArgs } from "@/server/reports";
import { useDatabase } from "@/server/db";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let q: Q;
let checking: number;
let savings: number;
let card: number;
let car: number;
let fuel: number;
let sales: number;

const insert = async (row: Record<string, string | number | null>) => {
  const full: Record<string, string | number | null> = { description: "x", paid: 1, purchase_date: row.date, ...row };
  const cols = Object.keys(full);
  return (await q.run(`INSERT INTO transactions (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, Object.values(full))).lastInsertRowid;
};
const category = async (name: string, kind: string, parent: number | null = null) =>
  (await q.run("INSERT INTO categories (name, kind, parent_id) VALUES (?, ?, ?)", [name, kind, parent])).lastInsertRowid;
const section = async (kind: "expense" | "income", args: Partial<ReportRowsArgs> = {}) =>
  categorySection(await reportRows({ from: "2026-12", to: "2026-12", basis: "purchase", ...args }), await listCategories({ includeArchived: true }), kind);

beforeEach(async () => {
  const db = createDb(":memory:");
  await migrate(db);
  // The queries under test run on the in-memory database.
  useDatabase(db);
  q = sql(db);
  checking = await saveAccount(q, { name: "Checking" });
  savings = await saveAccount(q, { name: "Savings" });
  card = await saveCard(q, { name: "Card", limit_cents: 500000, closing_day: 4, due_day: 10, payment_account_id: checking });
  car = await category("Carro", "expense");
  fuel = await category("Gasolina", "expense", car);
  sales = await category("Faturamento", "income");
});

describe("periods", () => {
  it("names whole Monday to Sunday weeks but sums only the days of the month", () => {
    const weeks = periodsFor("weekly", "2026-12");
    expect(weeks.map((w) => w.label)).toEqual(["30 Nov à 06 Dez", "07 Dez à 13 Dez", "14 Dez à 20 Dez", "21 Dez à 27 Dez", "28 Dez à 03 Jan"]);
    expect([weeks[0].start, weeks[0].end, weeks[4].end]).toEqual(["2026-12-01", "2026-12-06", "2026-12-31"]);
  });

  it("has no extra week when the month is exactly four weeks", () => {
    expect(periodsFor("weekly", "2027-02").map((w) => w.key)).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
  });

  it("covers every day of the month and the 12 months ending in it", () => {
    expect(periodsFor("daily", "2028-02")).toHaveLength(29);
    const months = periodsFor("monthly", "2026-12").map((p) => p.key);
    expect([months.length, months[0], months[11]]).toEqual([12, "2026-01", "2026-12"]);
  });
});

describe("category report", () => {
  it("counts unpaid items, not adjustments, transfers or bill payments", async () => {
    await insert({ type: "expense", amount_cents: -1000, date: "2026-12-20", account_id: checking, category_id: fuel, paid: 0 });
    await insert({ type: "expense", amount_cents: -200, date: "2026-12-06", account_id: checking, category_id: car });
    await insert({ type: "adjustment", amount_cents: -50, date: "2026-12-07", account_id: checking, category_id: 3 });
    await insert({ type: "adjustment", amount_cents: 2, date: "2026-12-07", account_id: checking, category_id: 4 });
    await insert({ type: "transfer", amount_cents: 9999, date: "2026-12-07", account_id: checking, to_account_id: savings, category_id: 1 });
    await insert({ type: "invoice_payment", amount_cents: -8888, date: "2026-12-07", account_id: checking, card_id: card, invoice_month: "2026-12", category_id: 2 });
    const expenses = await section("expense");
    expect(expenses.total).toBe(1200);
    expect(expenses.groups.map((g) => [g.name, g.total])).toEqual([["Carro", 1200]]);
    expect(expenses.groups[0].children.map((c) => [c.name, c.isParent, c.total])).toEqual([["Gasolina", false, 1000], ["Carro", true, 200]]);
    expect(expenses.groups[0].share).toBe(1);
    expect((await section("income")).total).toBe(0);
    expect((await section("expense", { paid: false })).total).toBe(1000);
    expect((await section("expense", { categories: [car] })).total).toBe(200);
    expect(reportKindOf({ type: "transfer" })).toBeNull();
  });

  it("moves card items, and only them, with the date basis", async () => {
    await createTransaction(q, { kind: "expense", description: "Watch", amount_cents: 30000, date: "2026-12-11", paid: true, origin: { type: "card", id: card }, category_id: fuel, repeat: { mode: "installment", count: 3, periodicity: "monthly" } });
    await insert({ type: "expense", amount_cents: -600, date: "2026-12-05", purchase_date: "2025-10-05", account_id: checking, category_id: car });
    const total = async (basis: ReportBasis, month: string) => (await section("expense", { basis, from: month, to: month })).total;
    expect(await total("purchase", "2026-12")).toBe(30600);
    expect(await total("purchase", "2025-10")).toBe(0);
    expect(await total("installment", "2026-12")).toBe(10600);
    expect(await total("invoice", "2026-12")).toBe(600);
    expect(await total("invoice", "2027-01")).toBe(10000);
    expect((await reportRows({ from: "2027-01", to: "2027-01", basis: "invoice" }))[0].report_date).toBe("2027-01-10");
  });

  it("adds up the chosen accounts and cards", async () => {
    await insert({ type: "expense", amount_cents: -1, date: "2026-12-01", account_id: checking, category_id: car });
    await insert({ type: "expense", amount_cents: -10, date: "2026-12-01", account_id: savings, category_id: car });
    await insert({ type: "expense", amount_cents: -100, date: "2026-12-01", card_id: card, invoice_month: "2026-12", category_id: car });
    expect((await section("expense", { accounts: [checking] })).total).toBe(1);
    expect((await section("expense", { accounts: [checking], cards: [card] })).total).toBe(101);
  });

  it("spreads each category over the periods", async () => {
    await insert({ type: "expense", amount_cents: -100, date: "2026-12-01", account_id: checking, category_id: fuel });
    await insert({ type: "expense", amount_cents: -30, date: "2026-12-08", account_id: checking, category_id: car });
    const weeks = periodsFor("weekly", "2026-12");
    const series = sectionSeries(await section("expense"), weeks);
    expect(series.lines[0].values).toEqual([100, 30, 0, 0, 0]);
    expect(seriesCsv([series], weeks)).toContain("Despesas;Carro;1,00;0,30;0,00;0,00;0,00");
  });
});

describe("tag report", () => {
  it("counts a row in each of its tags and ignores untagged rows", async () => {
    const id = await insert({ type: "expense", amount_cents: -100, date: "2026-12-01", account_id: checking, category_id: car });
    await insert({ type: "expense", amount_cents: -999, date: "2026-12-01", account_id: checking, category_id: car });
    for (const name of ["trip", "work"]) {
      const tag = await q.run("INSERT INTO tags (name) VALUES (?)", [name]);
      await q.run("INSERT INTO transaction_tags VALUES (?, ?)", [id, tag.lastInsertRowid]);
    }
    const result = tagSection(await reportRows({ from: "2026-12", to: "2026-12", basis: "purchase" }), (await listTags()).map((tag) => ({ ...tag, id: String(tag.id) })), "expense");
    expect(result.groups.map((g) => [g.name, g.total])).toEqual([["trip", 100], ["work", 100]]);
  });
});

describe("cash flow", () => {
  const weeks = periodsFor("weekly", "2026-12");

  it("leaves card purchases and transfers out and starts from the balance before the month", async () => {
    await insert({ type: "income", amount_cents: 5000, date: "2026-11-29", account_id: checking, category_id: sales });
    await insert({ type: "expense", amount_cents: -300, date: "2026-11-30", account_id: checking, category_id: car });
    await insert({ type: "income", amount_cents: 1000, date: "2026-12-02", account_id: savings, category_id: sales });
    await insert({ type: "transfer", amount_cents: 700, date: "2026-12-02", account_id: checking, to_account_id: savings, category_id: 1 });
    await insert({ type: "expense", amount_cents: -400, date: "2026-12-01", card_id: card, invoice_month: "2026-12", category_id: car });
    await payInvoice(q, { card_id: card, month: "2026-12", account_id: checking, amount_cents: 400, date: "2026-12-08" });

    const all = await cashFlow({ from: "2026-12", to: "2026-12" });
    expect(all.opening).toBe(4700);
    expect(flowRows(all.movements, weeks, all.opening).slice(0, 3).map((r) => [r.income, r.expense, r.result, r.balance])).toEqual([
      [1000, 0, 1000, 5700],
      [0, -400, -400, 5300],
      [0, 0, 0, 5300],
    ]);

    const from = await cashFlow({ from: "2026-12", to: "2026-12", account: checking });
    expect(flowRows(from.movements, weeks, from.opening)[0]).toMatchObject({ income: 0, expense: -700, balance: 4000 });
    const to = await cashFlow({ from: "2026-12", to: "2026-12", account: savings });
    expect(flowRows(to.movements, weeks, to.opening)[0]).toMatchObject({ income: 1700, expense: 0, balance: 1700 });
  });

  it("counts pending items and open bills only when asked", async () => {
    await insert({ type: "expense", amount_cents: -200, date: "2026-12-20", account_id: checking, category_id: car, paid: 0 });
    await insert({ type: "expense", amount_cents: -400, date: "2026-12-01", card_id: card, invoice_month: "2026-12", category_id: car });
    const balance = async (args: { includeUnpaid?: boolean; account?: number }) => {
      const flow = await cashFlow({ from: "2026-12", to: "2026-12", ...args });
      return flowRows(flow.movements, weeks, flow.opening)[4].balance;
    };
    expect(await balance({})).toBe(0);
    expect(await balance({ includeUnpaid: true })).toBe(-600);
    expect(await balance({ includeUnpaid: true, account: savings })).toBe(0);
  });

  it("lets balance adjustments change only the balance", async () => {
    await insert({ type: "expense", amount_cents: -100, date: "2026-12-01", account_id: checking, category_id: car });
    await insert({ type: "adjustment", amount_cents: -71, date: "2026-12-01", account_id: checking, category_id: 3 });
    for (const account of [undefined, checking]) {
      const flow = await cashFlow({ from: "2026-12", to: "2026-12", account });
      expect(flowRows(flow.movements, weeks, flow.opening)[0]).toMatchObject({ income: 0, expense: -100, result: -100, balance: -171 });
    }
  });

  it("sums the whole month in one row in the cumulative view", () => {
    const movements = [{ date: "2026-12-01", amount_cents: 100 }, { date: "2026-12-31", amount_cents: -30 }];
    expect(flowRows(movements, periodsFor("cumulative", "2026-12"), 10)).toEqual([{ key: "2026-12", label: "Dez de 2026", income: 100, expense: -30, result: 70, balance: 80 }]);
  });
});

describe("report URL", () => {
  it("keeps the old links working", () => {
    expect(parseReportQuery({ mes: "2026-10", aba: "fluxo" }, "2026-12")).toMatchObject({ month: "2026-10", tab: "fluxo", period: "semanal" });
    expect(parseReportQuery({ aba: "tags", base: "fatura", tipo: "receitas" }, "2026-12")).toMatchObject({ month: "2026-12", tab: "tags", basis: "fatura" });
    expect(parseReportQuery({}, "2026-12")).toMatchObject({ tab: "categorias", basis: "compra", period: "diario" });
  });

  it("round-trips the filters and drops invalid values", () => {
    const [cat1, cat2, acc, card] = [1, 2, 3, 4].map((n) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`);
    const query = parseReportQuery({ mes: "2026-11", cat: `${cat1},${cat2},x,60`, origem: `a${acc},c${card},z9,a1`, status: "pago", visao: "linhas", periodo: "semanal" }, "2026-12");
    expect(query).toMatchObject({ categories: [cat1, cat2], origins: [`a${acc}`, `c${card}`], status: "pago" });
    const url = new URL(reportHref(query, {}, "2026-12"), "http://localhost");
    expect(parseReportQuery(Object.fromEntries(url.searchParams), "2026-12")).toEqual(query);
    expect(parseReportQuery({ mes: "2026-13", periodo: "acumulado" }, "2026-12")).toMatchObject({ month: "2026-12", period: "diario" });
  });

  it("opens one account and forgets it when the tab changes", () => {
    const account = "55555555-5555-4555-8555-555555555555";
    const query = parseReportQuery({ aba: "contas", conta: account }, "2026-12");
    expect(query).toMatchObject({ tab: "contas", account, period: "diario" });
    expect(reportHref(query, { tab: "fluxo" }, "2026-12")).toBe("/relatorios?aba=fluxo");
  });
});

describe("chart geometry", () => {
  it("keeps the curve inside its values", () => {
    const path = smoothPath([[0, 0], [10, 50], [20, 0], [30, 0]]);
    const ys = [...path.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(50);
  });

  it("draws a whole ring for a single slice", () => {
    expect(donutSlice(100, 60, 0, 1).match(/A/g)).toHaveLength(4);
    expect(donutSlice(100, 60, 0, 1)).not.toContain("NaN");
  });
});
