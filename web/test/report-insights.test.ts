// @ts-nocheck -- uses the legacy SQLite layer (numeric ids), deleted in the next step of the migration to the Spring API.
import { beforeEach, describe, expect, it } from "vitest";
import { addMonths } from "@/domain/dates";
import { commitments, comparableDay, compareMonths } from "@/domain/report-insights";
import type { ReportRow } from "@/domain/reports";
import type { Category } from "@/domain/types";
import { parseReportQuery, reportHref } from "@/features/reports/query";
import { createTransaction, saveAccount, saveCard } from "@/server/mutations";
import { reportRows } from "@/server/reports";
import { useDatabase } from "@/server/db";
import { createDb, migrate, sql, type Q } from "@/server/sql";

let nextId = 1;
/** An unpaid account expense by default; `amount_cents` is signed, as in the database. */
const row = (report_date: string, amount_cents: number, patch: Partial<ReportRow> = {}): ReportRow => ({
  id: nextId++,
  type: "expense",
  description: "x",
  amount_cents,
  date: report_date,
  purchase_date: report_date,
  report_date,
  paid: 0,
  account_id: 1,
  to_account_id: null,
  card_id: null,
  invoice_month: null,
  category_id: null,
  notes: null,
  series_id: null,
  series_kind: null,
  installment_number: null,
  installment_total: null,
  tag_ids: null,
  ...patch,
});
const installment = (series: string, number: number, total: number, date: string, amount: number, patch: Partial<ReportRow> = {}) =>
  row(date, amount, { series_id: series, series_kind: "installment", installment_number: number, installment_total: total, description: series, ...patch });
const fixed = (series: string, date: string, amount: number, patch: Partial<ReportRow> = {}) => row(date, amount, { series_id: series, series_kind: "fixed", description: series, ...patch });

describe("commitments from the database", () => {
  let q: Q;
  let checking: number;
  let card: number;
  const load = () => reportRows({ from: "2026-12", to: "9999-12", basis: "invoice" });

  beforeEach(async () => {
    const db = createDb(":memory:");
    await migrate(db);
    // The queries under test run on the in-memory database.
    useDatabase(db);
    q = sql(db);
    checking = await saveAccount(q, { name: "Checking" });
    card = await saveCard(q, { name: "Card", limit_cents: 500000, closing_day: 4, due_day: 10, payment_account_id: checking });
    const series = { kind: "expense", paid: true, category_id: null } as const;
    // Bought after the December closing: bills of January, February and March.
    await createTransaction(q, { ...series, description: "Watch", amount_cents: 30000, date: "2026-12-11", origin: { type: "card", id: card }, repeat: { mode: "installment", count: 3, periodicity: "monthly" } });
    await createTransaction(q, { ...series, description: "Course", amount_cents: 8000, date: "2026-12-20", origin: { type: "account", id: checking }, repeat: { mode: "installment", count: 2, periodicity: "monthly" } });
  });

  it("counts card items in the month of the bill and account items on their date", async () => {
    const { months, plans } = commitments(await load(), "2026-12", 4);
    expect(months.map((m) => [m.month, m.installments])).toEqual([["2026-12", 4000], ["2027-01", 14000], ["2027-02", 10000], ["2027-03", 10000]]);
    expect(plans.map((p) => [p.description, p.account_id, p.card_id, p.lastMonth])).toEqual([["Course", checking, null, "2027-01"], ["Watch", null, card, "2027-03"]]);
  });

  it("drops an installment paid ahead on an earlier bill", async () => {
    await q.run("UPDATE transactions SET invoice_month = '2027-01' WHERE description = 'Watch' AND installment_number = 3");
    const { months, plans } = commitments(await load(), "2027-02", 2);
    expect(months.map((m) => m.installments)).toEqual([10000, 0]);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ amount: 10000, nextNumber: 2, count: 3, left: 1, owed: 10000, lastMonth: "2027-02" });
  });
});

describe("commitments", () => {
  it("counts paid items in the month but not in what is left to pay", () => {
    const rows = [installment("car", 15, 16, "2026-12-05", -600, { paid: 1 }), installment("car", 16, 16, "2027-01-05", -600), installment("tv", 5, 5, "2026-12-10", -100, { paid: 1 }), fixed("rent", "2026-12-07", -1000, { paid: 1 }), fixed("rent", "2027-01-07", -1000)];
    const { months, plans, fixed: expenses } = commitments(rows, "2026-12", 1, (r) => r.paid === 1);
    expect(months[0]).toMatchObject({ installments: 700, fixed: 1000, total: 1700 });
    expect(plans.map((p) => [p.key, p.nextNumber, p.left, p.owed])).toEqual([["car", 16, 1, 600]]);
    expect(expenses.map((e) => e.nextDate)).toEqual(["2027-01-07"]);
  });

  it("lists 12 months by default, across the year change, with zeros", () => {
    const { months } = commitments([installment("tv", 1, 1, "2027-01-05", -300), fixed("rent", "2027-01-31", -1000, { paid: 1 })], "2026-12");
    expect(months.map((m) => m.month)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "2027-07", "2027-08", "2027-09", "2027-10", "2027-11"]);
    expect(months[0]).toEqual({ month: "2026-12", installments: 0, fixed: 0, total: 0, income: 0 });
    expect(months[1]).toEqual({ month: "2027-01", installments: 300, fixed: 1000, total: 1300, income: 0 });
  });

  it("ignores one-off expenses, transfers, adjustments and bill payments", () => {
    const rows = [
      row("2026-12-01", -100),
      fixed("savings", "2026-12-02", 200, { type: "transfer", to_account_id: 2 }),
      row("2026-12-03", 300, { type: "adjustment" }),
      row("2026-12-04", -400, { type: "invoice_payment", card_id: 1, invoice_month: "2026-12" }),
    ];
    expect(commitments(rows, "2026-12", 1)).toEqual({ months: [{ month: "2026-12", installments: 0, fixed: 0, total: 0, income: 0 }], plans: [], fixed: [] });
  });

  it("adds up every income of the month, in a series or not", () => {
    const rows = [row("2026-12-01", 500, { type: "income", paid: 1 }), fixed("salary", "2026-12-05", 7000, { type: "income" }), installment("sale", 1, 2, "2026-12-09", 30, { type: "income" })];
    const result = commitments(rows, "2026-12", 1);
    expect(result.months[0]).toMatchObject({ total: 0, income: 7530 });
    expect([result.plans, result.fixed]).toEqual([[], []]);
  });

  it("describes a plan by its next installment, the lowest number on a shared day", () => {
    const own = { category_id: 7, account_id: null, card_id: 3 };
    const rows = [installment("sofa", 4, 4, "2027-02-10", -90, own), installment("sofa", 3, 4, "2027-01-10", -120, own), installment("sofa", 2, 4, "2027-01-10", -100, own), installment("sofa", 1, 4, "2026-12-10", -777, own)];
    expect(commitments(rows, "2027-01").plans).toEqual([{ key: "sofa", description: "sofa", ...own, amount: 100, nextNumber: 2, count: 4, left: 3, owed: 310, lastMonth: "2027-02" }]);
  });

  it("follows plans past the listed months", () => {
    const rows = [installment("long", 1, 3, "2027-11-10", -10), installment("long", 2, 3, "2027-12-10", -10), installment("long", 3, 3, "2028-01-10", -10), installment("later", 1, 1, "2028-03-10", -50)];
    const { months, plans } = commitments(rows, "2026-12");
    expect(months.reduce((sum, m) => sum + m.installments, 0)).toBe(10);
    expect(plans.map((p) => [p.key, p.left, p.owed, p.lastMonth])).toEqual([["long", 3, 30, "2028-01"], ["later", 1, 50, "2028-03"]]);
  });

  it("orders plans by last month, then what is owed, then description", () => {
    const rows = [
      installment("late", 1, 1, "2027-02-01", -900),
      installment("Bola", 1, 1, "2027-01-01", -100),
      installment("Água", 1, 1, "2027-01-20", -100),
      installment("big", 1, 1, "2027-01-30", -200),
    ];
    expect(commitments(rows, "2026-12").plans.map((p) => p.key)).toEqual(["big", "Água", "Bola", "late"]);
  });

  it("lists each fixed expense once, from its next date, biggest first", () => {
    const rows = [fixed("Luz", "2027-01-08", -900), fixed("Luz", "2026-12-08", -200), fixed("Luz", "2026-11-08", -800), fixed("Água", "2026-12-15", -200), fixed("Aluguel", "2027-01-05", -500, { category_id: 7 })];
    const result = commitments(rows, "2026-12").fixed;
    expect(result.map((f) => [f.key, f.amount, f.nextDate])).toEqual([["Aluguel", 500, "2027-01-05"], ["Água", 200, "2026-12-15"], ["Luz", 200, "2026-12-08"]]);
    expect(result[0]).toMatchObject({ description: "Aluguel", category_id: 7, account_id: 1, card_id: null });
  });
});

describe("comparing months", () => {
  const category = (id: number, name: string, parent_id: number | null = null, kind: Category["kind"] = "expense"): Category => ({ id, name, kind, parent_id, color: `c${id}`, icon: `i${id}`, archived: 0, system_key: null });
  const [CAR, FUEL, PARKING, FOOD, HOME, SALES] = [1, 2, 3, 4, 5, 6];
  const categories = [category(CAR, "Carro"), category(FUEL, "Gasolina", CAR), category(PARKING, "Estacionamento", CAR), category(FOOD, "Comida"), category(HOME, "Água"), category(SALES, "Faturamento", null, "income")];
  const spend = (date: string, category_id: number | null, cents: number) => row(date, -cents, { category_id });
  const earn = (date: string, cents: number) => row(date, cents, { type: "income", category_id: SALES });
  const compare = (rows: ReportRow[], args: Partial<Parameters<typeof compareMonths>[3]> = {}, kind: "expense" | "income" = "expense") => compareMonths(rows, categories, kind, { month: "2026-12", with: addMonths(args.month ?? "2026-12", -1), ...args });

  it("compares with the month before, across the year change", () => {
    const rows = [spend("2027-01-31", FUEL, 250), spend("2027-01-01", CAR, 50), spend("2026-12-31", FUEL, 200), spend("2026-11-30", FUEL, 999), spend("2027-02-01", FUEL, 999)];
    expect(compare(rows, { month: "2027-01" })).toEqual({
      kind: "expense",
      now: 300,
      before: 200,
      diff: 100,
      change: 0.5,
      up: [
        {
          key: "1", name: "Carro", color: "c1", icon: "i1", now: 300, before: 200, diff: 100, change: 0.5,
          children: [
            { key: "1", name: "Carro", isParent: true, now: 50, before: 0, diff: 50 },
            { key: "2", name: "Gasolina", isParent: false, now: 250, before: 200, diff: 50 },
          ],
        },
      ],
      down: [],
      same: [],
    });
  });

  it("compares any two months, in either order, ignoring the ones between", () => {
    const rows = [spend("2025-12-10", FOOD, 100), spend("2026-03-10", FOOD, 9999), spend("2026-05-10", FOOD, 150)];
    expect(compare(rows, { month: "2026-05", with: "2025-12" })).toMatchObject({ now: 150, before: 100, diff: 50 });
    expect(compare(rows, { month: "2025-12", with: "2026-05" })).toMatchObject({ now: 100, before: 150, diff: -50 });
  });

  it("compares only the kind asked for, without transfers, adjustments or bill payments", () => {
    const rows = [spend("2026-12-01", FOOD, 10), earn("2026-12-01", 300), earn("2026-11-01", 400), ...(["transfer", "adjustment", "invoice_payment"] as const).map((type) => row("2026-12-02", -999, { type, category_id: FOOD }))];
    expect(compare(rows)).toMatchObject({ now: 10, before: 0 });
    expect(compare(rows, {}, "income")).toMatchObject({ kind: "income", now: 300, before: 400, diff: -100, change: -0.25, down: [{ name: "Faturamento" }] });
  });

  it("averages the six months before, and no more", () => {
    const rows = [spend("2026-05-31", FOOD, 99999), spend("2026-06-01", FOOD, 500), spend("2026-11-30", FOOD, 100), spend("2026-12-01", FOOD, 150)];
    expect(compare(rows, { with: "average" })).toMatchObject({ now: 150, before: 100, diff: 50, change: 0.5 });
  });

  it("divides a short history by its months, from the first row of either kind, counting empty ones", () => {
    // September (income only), October (nothing) and November.
    expect(compare([earn("2026-09-15", 5000), spend("2026-11-10", FOOD, 900)], { with: "average" }).before).toBe(300);
  });

  it("looks for the first month with rows only inside the six months", () => {
    expect(compare([spend("2026-05-10", FOOD, 700), spend("2026-11-10", FOOD, 600)], { with: "average" }).before).toBe(600);
  });

  it("has nothing before when there is no history", () => {
    expect(compare([spend("2026-12-10", FOOD, 600)], { with: "average" })).toMatchObject({ now: 600, before: 0, diff: 600, change: null });
  });

  it("rounds the average per subcategory so parents and total add up", () => {
    // Over three months: 100/3 = 33 for each of three, 50/3 = 17. Rounding the sums instead would give 100 and 117.
    const rows = [spend("2026-09-01", FUEL, 100), spend("2026-10-01", PARKING, 100), spend("2026-11-01", CAR, 100), spend("2026-11-01", FOOD, 50)];
    const result = compare(rows, { with: "average" });
    expect(result.down.map((c) => [c.name, c.before, c.children.map((child) => child.before)])).toEqual([["Carro", 99, [33, 33, 33]], ["Comida", 17, [17]]]);
    expect(result).toMatchObject({ before: 116, diff: -116, change: -1 });
  });

  it("stops both sides at the same day, that day included", () => {
    const rows = [spend("2026-12-12", FOOD, 100), spend("2026-12-13", FOOD, 1000), spend("2026-11-12", FOOD, 80), spend("2026-11-13", FOOD, 2000)];
    expect(compare(rows, { untilDay: 12 })).toMatchObject({ now: 100, before: 80 });
  });

  it("measures the history before cutting the days", () => {
    expect(compare([spend("2026-10-28", FOOD, 500), spend("2026-11-05", FOOD, 100)], { with: "average", untilDay: 12 }).before).toBe(50);
  });

  it("subtracts refunds and has no percentage over a negative base", () => {
    const rows = [spend("2026-12-01", FOOD, 100), spend("2026-12-02", FOOD, -30), spend("2026-11-01", FOOD, 20), spend("2026-11-02", FOOD, -70)];
    expect(compare(rows).up[0]).toMatchObject({ now: 70, before: -50, diff: 120, change: null });
  });

  it("splits categories into up, down and same, leaving out the ones at zero", () => {
    const extra = [category(10, "Viagem"), category(11, "Lazer"), category(12, "Saúde"), category(13, "Pets"), category(14, "Roupas")];
    // Category, now, before.
    const amounts: [number, number, number][] = [[10, 30, 20], [FOOD, 90, 40], [11, 10, 20], [12, 5, 95], [13, 60, 60], [HOME, 8, 8]];
    const rows = [...amounts.flatMap(([id, now, before]) => [spend("2026-12-01", id, now), spend("2026-11-01", id, before)]), spend("2026-12-01", 14, 40), spend("2026-12-02", 14, -40)];
    const result = compareMonths(rows, [...categories, ...extra], "expense", { month: "2026-12", with: "2026-11" });
    const names = (list: { name: string; diff: number }[]) => list.map((c) => [c.name, c.diff]);
    expect(names(result.up)).toEqual([["Comida", 50], ["Viagem", 10]]);
    expect(names(result.down)).toEqual([["Saúde", -90], ["Lazer", -10]]);
    expect(names(result.same)).toEqual([["Água", 0], ["Pets", 0]]);
    expect(result).toMatchObject({ now: 203, before: 243, diff: -40 });
  });

  it("orders subcategories by the size of the change, then name, without the ones at zero", () => {
    const rows = [
      spend("2026-12-01", FUEL, 100), spend("2026-12-01", PARKING, 20), spend("2026-11-01", PARKING, 120),
      spend("2026-12-01", CAR, 200), spend("2026-12-01", 20, 5), spend("2026-12-02", 20, -5),
    ];
    const [car] = compareMonths(rows, [...categories, category(20, "Multas", CAR)], "expense", { month: "2026-12", with: "2026-11" }).up;
    expect(car.children.map((c) => [c.name, c.diff])).toEqual([["Carro", 200], ["Estacionamento", -100], ["Gasolina", 100]]);
  });

  it("groups items without a category", () => {
    expect(compare([spend("2026-12-01", null, 40)]).up).toEqual([
      { key: "none", name: "Sem categoria", color: "9ca3af", icon: null, now: 40, before: 0, diff: 40, change: null, children: [{ key: "none", name: "Sem categoria", isParent: true, now: 40, before: 0, diff: 40 }] },
    ]);
  });
});

describe("comparable day", () => {
  it.each([
    ["the current month", "2026-12", "2026-12-12", 12],
    ["its last day", "2027-02", "2027-02-28", null],
    ["the day before the last of a leap February", "2028-02", "2028-02-28", 28],
    ["a past month", "2026-11", "2026-12-12", null],
    ["a future month", "2027-01", "2026-12-12", null],
  ])("handles %s", (_, month, today, expected) => {
    expect(comparableDay(month, today)).toBe(expected);
  });
});

describe("report URL of the new tabs", () => {
  const paramsOf = (href: string) => Object.fromEntries(new URL(href, "http://localhost").searchParams);

  it("leaves the defaults out", () => {
    for (const tab of ["compromissos", "comparar"]) {
      const query = parseReportQuery({ aba: tab }, "2026-12");
      expect(query).toMatchObject({ tab, first: null, second: null, wholeMonth: false });
      expect(reportHref(query, {}, "2026-12")).toBe(`/relatorios?aba=${tab}`);
    }
  });

  it.each(["2025-12", "2027-03", "media"])("round-trips the months compared, from %s", (de) => {
    const params = { mes: "2026-11", aba: "comparar", de, para: "2026-01", mesinteiro: "1" };
    const query = parseReportQuery(params, "2026-12");
    expect(query).toMatchObject({ month: "2026-11", tab: "comparar", first: de, second: "2026-01", wholeMonth: true });
    expect(paramsOf(reportHref(query, {}, "2026-12"))).toEqual(params);
  });

  it("falls back to the defaults on invalid options", () => {
    expect(parseReportQuery({ aba: "comparar", de: "2026-13", para: "media", mesinteiro: "sim" }, "2026-12")).toMatchObject({ first: null, second: null, wholeMonth: false });
  });

  it("asks for the second month again when both are the same", () => {
    expect(parseReportQuery({ aba: "comparar", de: "2026-11", para: "2026-11" }, "2026-12")).toMatchObject({ first: "2026-11", second: null });
  });
});
