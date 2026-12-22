import { describe, expect, it } from "vitest";
import { addMonthsToDate, greeting, monthLabel, monthShort, periodLabel } from "@/domain/dates";
import { invoiceClosingDate, invoiceDueDate, invoiceMonthFor, invoiceStatus } from "@/domain/invoice";
import { formatBRL, splitInstallments } from "@/domain/money";
import { occurrenceDate } from "@/domain/schedule";

const itau = { closingDay: 4, dueDay: 10 };
const nubank = { closingDay: 5, dueDay: 12 };

describe("invoiceMonthFor", () => {
  it("puts a purchase before the closing day in this month's bill", () => {
    expect(invoiceMonthFor("2026-12-03", itau)).toBe("2026-12");
  });
  it("moves a purchase on or after the closing day to the next bill", () => {
    expect(invoiceMonthFor("2026-12-04", itau)).toBe("2027-01");
    expect(invoiceMonthFor("2026-12-11", itau)).toBe("2027-01");
  });
  it("adds a month when the bill is due after the month it closes", () => {
    expect(invoiceMonthFor("2026-12-10", { closingDay: 25, dueDay: 5 })).toBe("2027-01");
    expect(invoiceMonthFor("2026-12-26", { closingDay: 25, dueDay: 5 })).toBe("2027-02");
  });
});

describe("invoice dates", () => {
  it("derives closing and due dates", () => {
    expect(invoiceDueDate("2027-01", itau)).toBe("2027-01-10");
    expect(invoiceClosingDate("2027-01", itau)).toBe("2027-01-04");
    expect(invoiceClosingDate("2027-01", { closingDay: 25, dueDay: 5 })).toBe("2026-12-25");
  });
  it("clamps due days past the end of the month", () => {
    expect(invoiceDueDate("2027-02", { closingDay: 20, dueDay: 31 })).toBe("2027-02-28");
  });
  it("tells the bill status", () => {
    const base = { invoice: "2027-01", card: nubank };
    expect(invoiceStatus({ ...base, totalCents: -1000, paidCents: 0, today: "2026-12-20" })).toBe("open");
    expect(invoiceStatus({ ...base, totalCents: -1000, paidCents: 0, today: "2027-01-07" })).toBe("closed");
    expect(invoiceStatus({ ...base, totalCents: -1000, paidCents: 0, today: "2027-01-13" })).toBe("overdue");
    expect(invoiceStatus({ ...base, totalCents: -1000, paidCents: 1000, today: "2027-01-13" })).toBe("paid");
    expect(invoiceStatus({ ...base, totalCents: -1000, paidCents: 0, today: "2026-11-01" })).toBe("future");
  });
});

describe("money", () => {
  it("splits installments with the remainder on the first", () => {
    expect(splitInstallments(-10000, 3)).toEqual([-3334, -3333, -3333]);
    expect(splitInstallments(1000, 4)).toEqual([250, 250, 250, 250]);
  });
  it("formats negative and positive amounts as BRL", () => {
    expect(formatBRL(-97490)).toBe("R$ -974,90");
    expect(formatBRL(545546)).toBe("R$ 5.455,46");
    expect(formatBRL(-0)).toBe("R$ 0,00");
  });
});

describe("dates", () => {
  it("clamps month arithmetic", () => {
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(occurrenceDate("2026-12-20", "monthly", 2)).toBe("2027-02-20");
    expect(occurrenceDate("2026-12-20", "biweekly", 1)).toBe("2027-01-04");
  });
  it("labels the period and greets by Brasília time", () => {
    expect(periodLabel("2026-12")).toBe("1 Dez - 31 Dez");
    expect(greeting(new Date("2026-12-12T16:00:00Z"))).toBe("Boa tarde");
    expect(greeting(new Date("2026-12-12T11:00:00Z"))).toBe("Bom dia");
    expect(greeting(new Date("2026-12-13T01:00:00Z"))).toBe("Boa noite");
  });
});

describe("month names", () => {
  it("writes the month in full and short", () => {
    expect(monthLabel("2026-12")).toBe("Dezembro 2026");
    expect(monthShort("2026-03")).toBe("Mar/26");
  });
});
