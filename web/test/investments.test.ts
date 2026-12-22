import { describe, expect, it } from "vitest";
import { allocation, growth, isSymbol, type FixedTerms, type IndexKind, type Rate, type Rates } from "@/domain/investments";

// Calendar used below: 2026-12-07 is a Monday, 2026-12-11 a Friday, and Christmas of 2026 falls on a Friday.

const terms = (index: IndexKind, rate = 1, maturity: string | null = null): FixedTerms => ({ index, rate, maturity });
const NO_RATES: Rates = { cdi: [], selic: [], ipca: [], savings: [] };
const rates = (input: Partial<Rates>): Rates => ({ ...NO_RATES, ...input });

/** Five different values, so a wrong day shows in the result. */
const WEEK: Rate[] = [
  { date: "2026-12-07", value: 0.0005 },
  { date: "2026-12-08", value: 0.0006 },
  { date: "2026-12-09", value: 0.0007 },
  { date: "2026-12-10", value: 0.0008 },
  { date: "2026-12-11", value: 0.0009 },
];

/** 13,65% a year, what the app takes when the Banco Central never answered. */
const DEFAULT_DAILY = 1.1365 ** (1 / 252) - 1;

describe("growth", () => {
  it("is nothing without terms", () => {
    expect(growth(null, rates({ cdi: WEEK }), "2026-01-01", "2026-12-31")).toBe(1);
  });

  it.each(["cdi", "selic", "prefixed", "ipca", "savings"] as const)("is nothing for %s on the day of the deposit, or before it", (index) => {
    const all = rates({ cdi: WEEK, selic: WEEK, savings: WEEK, ipca: [{ date: "2026-12-01", value: 0.01 }] });
    expect(growth(terms(index, 0.1), all, "2026-12-08", "2026-12-08")).toBe(1);
    expect(growth(terms(index, 0.1), all, "2026-12-08", "2026-12-07")).toBe(1);
  });

  describe("CDI", () => {
    it("compounds the rate of each business day, from the day of the deposit to the eve", () => {
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-07", "2026-12-08")).toBeCloseTo(1.0005, 12);
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-07", "2026-12-10")).toBeCloseTo(1.0005 * 1.0006 * 1.0007, 12);
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-09", "2026-12-11")).toBeCloseTo(1.0007 * 1.0008, 12);
    });

    it("applies the share to each day, not to the total", () => {
      expect(growth(terms("cdi", 1.1), rates({ cdi: WEEK }), "2026-12-07", "2026-12-10")).toBeCloseTo(1.00055 * 1.00066 * 1.00077, 12);
      expect(growth(terms("cdi", 0.9), rates({ cdi: WEEK }), "2026-12-07", "2026-12-09")).toBeCloseTo(1.00045 * 1.00054, 12);
    });

    it("repeats the last rate on the days not published yet", () => {
      // Thursday and Friday published; Monday 14 and Tuesday 15 not.
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-10", "2026-12-16")).toBeCloseTo(1.0008 * 1.0009 * 1.0009 ** 2, 12);
      // Nothing published since the deposit.
      expect(growth(terms("cdi", 1.1), rates({ cdi: WEEK }), "2026-12-14", "2026-12-16")).toBeCloseTo(1.00099 ** 2, 12);
    });

    it("takes the first rate for the days before it", () => {
      // Thursday 3 and Friday 4, then Monday 7.
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-03", "2026-12-08")).toBeCloseTo(1.0005 ** 3, 12);
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-03", "2026-12-04")).toBeCloseTo(1.0005, 12);
    });

    it("uses 13,65% a year when there are no rates at all", () => {
      expect(growth(terms("cdi"), NO_RATES, "2026-12-07", "2026-12-10")).toBeCloseTo(1.1365 ** (3 / 252), 12);
      expect(growth(terms("cdi", 1.1), NO_RATES, "2026-12-07", "2026-12-10")).toBeCloseTo((1 + DEFAULT_DAILY * 1.1) ** 3, 12);
    });

    it("does not yield on the weekend", () => {
      const friday = growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-11", "2026-12-12");
      expect(friday).toBeCloseTo(1.0009, 12);
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-11", "2026-12-14")).toBe(friday);
      expect(growth(terms("cdi"), rates({ cdi: WEEK }), "2026-12-12", "2026-12-14")).toBe(1);
    });
  });

  it("follows the Selic by its own rates", () => {
    const both = rates({ selic: WEEK, cdi: WEEK.map((r) => ({ ...r, value: 0.5 })) });
    expect(growth(terms("selic"), both, "2026-12-07", "2026-12-09")).toBeCloseTo(1.0005 * 1.0006, 12);
    expect(growth(terms("selic"), NO_RATES, "2026-12-07", "2026-12-09")).toBeCloseTo(1.1365 ** (2 / 252), 12);
  });

  describe("prefixed", () => {
    it("gives the whole rate in 252 business days", () => {
      // 2026 has 261 weekdays and 12 holidays on them: 249. Then January 4, 5 and 6 of 2027.
      expect(growth(terms("prefixed", 0.12), NO_RATES, "2026-01-01", "2027-01-01")).toBeCloseTo(1.12 ** (249 / 252), 12);
      expect(growth(terms("prefixed", 0.12), NO_RATES, "2026-01-01", "2027-01-07")).toBeCloseTo(1.12, 12);
    });

    it.each([
      ["a weekend", "2026-12-11", "2026-12-14"],
      ["Christmas", "2026-12-24", "2026-12-28"],
      ["Carnival", "2026-02-13", "2026-02-18"],
      ["Good Friday", "2026-04-02", "2026-04-06"],
      ["Corpus Christi", "2026-06-03", "2026-06-05"],
    ])("counts a single business day across %s", (_, from, until) => {
      expect(growth(terms("prefixed", 0.12), NO_RATES, from, until)).toBeCloseTo(1.12 ** (1 / 252), 12);
    });

    it("counts November 20 as a business day before 2024, when it became a national holiday", () => {
      // Friday 17 and Monday 20.
      expect(growth(terms("prefixed", 0.12), NO_RATES, "2023-11-17", "2023-11-21")).toBeCloseTo(1.12 ** (2 / 252), 12);
    });
  });

  describe("IPCA", () => {
    const ipca: Rate[] = [
      { date: "2026-09-01", value: 0.005 },
      { date: "2026-10-01", value: 0.004 },
    ];

    it("takes each month in proportion to its days", () => {
      // 15 of the 30 days of September and 10 of the 31 of October.
      expect(growth(terms("ipca", 0), rates({ ipca }), "2026-09-16", "2026-10-11")).toBeCloseTo(1.005 ** (15 / 30) * 1.004 ** (10 / 31), 12);
      expect(growth(terms("ipca", 0), rates({ ipca }), "2026-09-01", "2026-11-01")).toBeCloseTo(1.005 * 1.004, 12);
      expect(growth(terms("ipca", 0), rates({ ipca }), "2026-09-10", "2026-09-13")).toBeCloseTo(1.005 ** (3 / 30), 12);
    });

    it("adds the rate above the inflation over the business days", () => {
      // September 16-18, 21-25 and 28-30, then October 1, 2 and 5-9: 18 days.
      expect(growth(terms("ipca", 0.06), rates({ ipca }), "2026-09-16", "2026-10-11")).toBeCloseTo(1.005 ** (15 / 30) * 1.004 ** (10 / 31) * 1.06 ** (18 / 252), 12);
    });

    it("repeats the last month while the next ones are not published", () => {
      expect(growth(terms("ipca", 0), rates({ ipca }), "2026-10-01", "2026-12-16")).toBeCloseTo(1.004 * 1.004 * 1.004 ** (15 / 31), 12);
    });

    it("is only the rate above it when no month is known", () => {
      expect(growth(terms("ipca", 0.06), NO_RATES, "2026-12-07", "2026-12-10")).toBeCloseTo(1.06 ** (3 / 252), 12);
    });
  });

  describe("poupança", () => {
    const savings: Rate[] = [
      { date: "2026-01-10", value: 0.006 },
      { date: "2026-02-01", value: 0.007 },
      { date: "2026-02-10", value: 0.0055 },
      { date: "2026-03-01", value: 0.0065 },
    ];

    it("yields only on the day of the deposit, with the rate of the anniversary before", () => {
      const at = (until: string) => growth(terms("savings"), rates({ savings }), "2026-01-10", until);
      expect(at("2026-02-09")).toBe(1);
      expect(at("2026-02-10")).toBeCloseTo(1.006, 12);
      expect(at("2026-03-09")).toBeCloseTo(1.006, 12);
      expect(at("2026-03-10")).toBeCloseTo(1.006 * 1.0055, 12);
      // March 10 is not published: the last rate is used.
      expect(at("2026-04-10")).toBeCloseTo(1.006 * 1.0055 * 1.0065, 12);
    });

    it.each(["2026-01-29", "2026-01-30", "2026-01-31"])("counts a deposit of %s from the 1st of the next month", (from) => {
      const at = (until: string) => growth(terms("savings"), rates({ savings }), from, until);
      expect(at("2026-02-28")).toBe(1);
      expect(at("2026-03-01")).toBeCloseTo(1.007, 12);
      expect(at("2026-03-31")).toBeCloseTo(1.007, 12);
      expect(at("2026-04-01")).toBeCloseTo(1.007 * 1.0065, 12);
    });

    it("counts the 28th from the 28th, and turns the year", () => {
      expect(growth(terms("savings"), NO_RATES, "2026-01-28", "2026-02-27")).toBe(1);
      expect(growth(terms("savings"), NO_RATES, "2026-01-28", "2026-02-28")).toBeCloseTo(1.005, 12);
      expect(growth(terms("savings"), NO_RATES, "2026-12-31", "2027-01-31")).toBe(1);
      expect(growth(terms("savings"), NO_RATES, "2026-12-31", "2027-02-01")).toBeCloseTo(1.005, 12);
    });

    it("is 0,5% a month when there are no rates", () => {
      expect(growth(terms("savings"), NO_RATES, "2025-12-14", "2026-12-14")).toBeCloseTo(1.005 ** 12, 12);
    });
  });

  describe("maturity", () => {
    it("stops the yield on that day", () => {
      const cdi = rates({ cdi: WEEK });
      const until = (date: string) => growth(terms("cdi", 1, "2026-12-09"), cdi, "2026-12-07", date);
      expect(until("2026-12-08")).toBeCloseTo(1.0005, 12);
      expect(until("2026-12-09")).toBeCloseTo(1.0005 * 1.0006, 12);
      expect(until("2027-12-09")).toBe(until("2026-12-09"));
    });

    it("never yields when it was already due at the deposit", () => {
      expect(growth(terms("prefixed", 0.1, "2026-12-07"), NO_RATES, "2026-12-07", "2027-12-07")).toBe(1);
      expect(growth(terms("prefixed", 0.1, "2026-12-01"), NO_RATES, "2026-12-07", "2027-12-07")).toBe(1);
    });
  });
});

describe("allocation", () => {
  it("is empty with nothing invested", () => {
    expect(allocation([])).toEqual([]);
    expect(allocation([{ class: "stock", value_cents: 0 }])).toEqual([]);
  });

  it("adds the investments of each class, largest first, and leaves out the empty ones", () => {
    expect(
      allocation([
        { class: "fixed", value_cents: 10000 },
        { class: "stock", value_cents: 25000 },
        { class: "etf", value_cents: 0 },
        { class: "fixed", value_cents: 20000 },
        { class: "crypto", value_cents: 45000 },
      ]),
    ).toEqual([
      { class: "crypto", value_cents: 45000, share: 0.45 },
      { class: "fixed", value_cents: 30000, share: 0.3 },
      { class: "stock", value_cents: 25000, share: 0.25 },
    ]);
  });
});

describe("isSymbol", () => {
  it.each(["PETR4", "BTC", "B3SA3", "1INCH"])("takes %s", (symbol) => expect(isSymbol(symbol)).toBe(true));
  it.each(["", "petr4", "PETR4.SA", "BTC-USD", "../X", "ABCDEFGHIJKLMNOP"])("refuses %j", (symbol) => expect(isSymbol(symbol)).toBe(false));
});
