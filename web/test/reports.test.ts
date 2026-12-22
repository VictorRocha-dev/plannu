import { describe, expect, it } from "vitest";
import { reportDate, reportKindOf } from "@/domain/reports";
import { donutSlice, smoothPath } from "@/features/reports/chartMath";
import { parseReportQuery, reportHref } from "@/features/reports/query";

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

describe("what a report counts", () => {
  it("counts only expenses and income", () => {
    expect([reportKindOf({ type: "expense" }), reportKindOf({ type: "income" }), reportKindOf({ type: "transfer" }), reportKindOf({ type: "invoice_payment" }), reportKindOf({ type: "adjustment" })]).toEqual(["expense", "income", null, null, null]);
  });

  it("moves only card items with the date basis", () => {
    const account = { card_id: null, date: "2026-12-10", purchase_date: "2026-12-10", invoice_month: null };
    const card = { card_id: "c1", date: "2027-01-05", purchase_date: "2026-12-20", invoice_month: "2027-01" };
    expect([reportDate(account, "purchase"), reportDate(account, "invoice")]).toEqual(["2026-12-10", "2026-12-10"]);
    expect([reportDate(card, "purchase"), reportDate(card, "installment")]).toEqual(["2026-12-20", "2027-01-05"]);
    expect(reportDate(card, "invoice")).toBe("2027-01-01");
    expect(reportDate(card, "invoice", { closing_day: 4, due_day: 10 })).toBe("2027-01-10");
    expect(reportDate({ ...card, invoice_month: null }, "invoice")).toBe("2027-01-05");
  });
});
