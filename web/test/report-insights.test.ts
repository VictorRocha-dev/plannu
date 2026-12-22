import { describe, expect, it } from "vitest";
import { commitments } from "@/domain/report-insights";
import type { ReportRow } from "@/domain/reports";
import { parseReportQuery, reportHref } from "@/features/reports/query";

let nextId = 1;
/** An unpaid account expense by default; `amount_cents` is signed, as in the database. */
const row = (report_date: string, amount_cents: number, patch: Partial<ReportRow> = {}): ReportRow => ({
  id: String(nextId++),
  type: "expense",
  description: "x",
  amount_cents,
  date: report_date,
  purchase_date: report_date,
  report_date,
  paid: 0,
  account_id: "1",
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
      fixed("savings", "2026-12-02", 200, { type: "transfer", to_account_id: "2" }),
      row("2026-12-03", 300, { type: "adjustment" }),
      row("2026-12-04", -400, { type: "invoice_payment", card_id: "1", invoice_month: "2026-12" }),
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
    const own = { category_id: "7", account_id: null, card_id: "3" };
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
    const rows = [fixed("Luz", "2027-01-08", -900), fixed("Luz", "2026-12-08", -200), fixed("Luz", "2026-11-08", -800), fixed("Água", "2026-12-15", -200), fixed("Aluguel", "2027-01-05", -500, { category_id: "7" })];
    const result = commitments(rows, "2026-12").fixed;
    expect(result.map((f) => [f.key, f.amount, f.nextDate])).toEqual([["Aluguel", 500, "2027-01-05"], ["Água", 200, "2026-12-15"], ["Luz", 200, "2026-12-08"]]);
    expect(result[0]).toMatchObject({ description: "Aluguel", category_id: "7", account_id: "1", card_id: null });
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
