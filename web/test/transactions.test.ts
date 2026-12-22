import { describe, expect, it } from "vitest";
import type { Category, Invoice, Transaction } from "@/domain/types";
import { expensesByCategory, invoiceDayLabel, invoiceFigures } from "@/features/cards/InvoiceBreakdown";
import { csvText, transactionsCsv } from "@/features/transactions/csv";
import { accountInView, groupByDate, listedTransactions, listTotals } from "@/features/transactions/totals";

const CHECKING = "1";
const SAVINGS = "2";

const row = (patch: Partial<Transaction>): Transaction => ({
  id: "1", type: "expense", description: "Row", amount_cents: -100, date: "2026-12-02", purchase_date: "2026-12-02", paid: 1, account_id: CHECKING, to_account_id: null, card_id: null,
  invoice_month: null, category_id: null, notes: null, series_id: null, series_kind: null, installment_number: null, installment_total: null, tag_ids: null, ...patch,
});

const month = [
  row({ id: "1", type: "income", amount_cents: 400000 }),
  row({ id: "2", amount_cents: -20000, paid: 0 }),
  row({ id: "3", amount_cents: -82500, account_id: null, card_id: "1", invoice_month: "2027-01" }),
  row({ id: "4", type: "income", amount_cents: 4900, account_id: null, card_id: "1", invoice_month: "2026-12" }),
  row({ id: "5", type: "adjustment", amount_cents: 1 }),
  row({ id: "6", type: "transfer", amount_cents: 50000, account_id: SAVINGS, to_account_id: CHECKING }),
  row({ id: "7", type: "invoice_payment", amount_cents: -161307, card_id: "1", invoice_month: "2026-12" }),
];

describe("lançamentos list", () => {
  it("leaves bill payments out, since the card purchases are already listed", () => {
    expect(listedTransactions(month, []).map((t) => t.id)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(listedTransactions(month, ["a1", "c1"]).some((t) => t.type === "invoice_payment")).toBe(false);
  });

  it("shows bill payments when only accounts are filtered (bank statement)", () => {
    expect(listedTransactions(month, ["a1"]).some((t) => t.type === "invoice_payment")).toBe(true);
  });

  it("totals accounts and card items, paid or not, without transfers", () => {
    expect(listTotals(listedTransactions(month, []))).toEqual({ income: 404901, expense: -102500, transfers: 0, total: 302401 });
  });

  it("counts transfers by direction in the statement of one account", () => {
    const transfer = [month[5]];
    expect(listTotals(transfer, accountInView(["a1"])).total).toBe(50000);
    expect(listTotals(transfer, accountInView(["a2"])).total).toBe(-50000);
    expect(accountInView(["a1", "a2"])).toBeUndefined();
    expect(accountInView(["c1"])).toBeUndefined();
  });

  it("groups by day, newest first, keeping the entry order inside a day", () => {
    const rows = [row({ id: "9", date: "2026-12-11" }), row({ id: "8", date: "2026-12-11" }), row({ id: "3", date: "2026-12-13" })];
    expect(groupByDate(rows).map(([date, items]) => [date, items.map((t) => t.id)])).toEqual([
      ["2026-12-13", ["3"]],
      ["2026-12-11", ["8", "9"]],
    ]);
  });
});

describe("csv", () => {
  it("neutralizes formulas and quotes separators in text", () => {
    expect(["=1+1", "+55", "-x", "@sum"].map(csvText)).toEqual(["'=1+1", "'+55", "'-x", "'@sum"]);
    expect(csvText('a;"b"')).toBe('"a;""b"""');
    expect(csvText("line 1\nline 2")).toBe('"line 1\nline 2"');
  });

  it("writes BOM, semicolons and decimal comma, keeping negative values numeric", () => {
    const refs = { account: () => ({ name: "Itau" }), card: () => ({ name: "Card " }), category: () => undefined, tag: () => undefined };
    const csv = transactionsCsv([row({ description: "=cmd", amount_cents: -82505 })], refs);
    expect(csv.startsWith("\uFEFFData;Descrição;Valor;")).toBe(true);
    expect(csv.split("\r\n")[1]).toBe("02/12/2026;'=cmd;-825,05;Despesa;Pago;Itau;;;;;;");
  });
});

describe("card bill", () => {
  const category = (id: string, name: string, parent_id: string | null = null): Category => ({ id, name, kind: "expense", color: "ef4444", icon: "food", parent_id, archived: 0, system_key: null });

  it("rolls subcategories up into their parents, biggest first", () => {
    const categories = [category("1", "Food"), category("2", "Market", "1"), category("3", "Health")];
    const items = [row({ amount_cents: -1000, category_id: "3" }), row({ amount_cents: -2000, category_id: "2" }), row({ amount_cents: -1000, category_id: "1" }), row({ type: "income", amount_cents: 500, category_id: "3" }), month[6]];
    const { totalCents, slices } = expensesByCategory(items, categories);
    expect(totalCents).toBe(4000);
    expect(slices.map((s) => [s.name, s.totalCents, s.share])).toEqual([
      ["Food", 3000, 0.75],
      ["Health", 1000, 0.25],
    ]);
  });

  it("separates the previous balance, the items and what is still owed", () => {
    const record: Invoice = { card_id: "1", month: "2026-12", total_cents: -15000, carried_cents: -5000, paid_cents: 4000, moved_cents: 0, closing_date: "", due_date: "" };
    const items = [row({ amount_cents: -10000 }), row({ type: "invoice_payment", amount_cents: -4000 })];
    expect(invoiceFigures(items, record)).toEqual({ itemsCents: 10000, previousCents: 5000, totalCents: 15000, paidCents: 4000, owedCents: 11000, movedCents: 0 });
  });

  it("adds the year to a day only when it is not the year the bill is due", () => {
    expect(invoiceDayLabel("2026-12-13", "2027-01")).toBe("DOM, 13 DEZ 2026");
    expect(invoiceDayLabel("2026-11-23", "2026-12")).toBe("SEG, 23 NOV");
  });
});

