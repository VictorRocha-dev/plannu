import { describe, expect, it } from "vitest";
import { allocation, growth, isSymbol, NO_RATES, PositionFailure, positionOf, roundQuantity, type AssetClass, type FixedTerms, type IndexKind, type Move, type Rate, type Rates } from "@/domain/investments";

// Calendar used below: 2026-12-07 is a Monday, 2026-12-11 a Friday, and Christmas of 2026 falls on a Friday.

const terms = (index: IndexKind, rate = 1, maturity: string | null = null): FixedTerms => ({ index, rate, maturity });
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

const END = "2026-12-31";
const buy = (date: string, amount_cents: number, quantity: number | null = null): Move => ({ kind: "buy", date, amount_cents, quantity });
const sell = (date: string, amount_cents: number, quantity: number | null = null, closes = false): Move => ({ kind: "sell", date, amount_cents, quantity, closes });
const dividend = (date: string, amount_cents: number): Move => ({ kind: "dividend", date, amount_cents, quantity: null });
const worth = (date: string, amount_cents: number): Move => ({ kind: "value", date, amount_cents, quantity: null });

describe("positionOf quoted investments", () => {
  const stock = (moves: Move[], until = END, assetClass: AssetClass = "stock") => positionOf(assetClass, null, moves, NO_RATES, until);

  it("is empty with no moves", () => {
    expect(stock([])).toMatchObject({ quantity: 0, cost_cents: 0, value_cents: null, realized_cents: 0, dividends_cents: 0, closed: true });
  });

  it("averages the price of several buys", () => {
    // 100 at R$ 30,00 and 50 at R$ 36,00: 150 at R$ 32,00.
    const p = stock([buy("2026-12-01", 300000, 100), buy("2026-12-02", 180000, 50)]);
    expect(p).toMatchObject({ quantity: 150, cost_cents: 480000, value_cents: null, realized_cents: 0, closed: false });
    expect(p.cost_cents / p.quantity).toBe(3200);
  });

  it("takes out the average cost on a partial sell and keeps the average price", () => {
    const p = stock([buy("2026-12-01", 300000, 100), buy("2026-12-02", 180000, 50), sell("2026-12-03", 210000, 60)]);
    // 60 at R$ 32,00 cost R$ 1.920,00.
    expect(p).toMatchObject({ quantity: 90, cost_cents: 288000, realized_cents: 18000, closed: false });
    expect([...p.gains]).toEqual([[2, 18000]]);
    expect(p.cost_cents / p.quantity).toBe(3200);
  });

  it("realizes a loss", () => {
    expect(stock([buy("2026-12-01", 300000, 100), sell("2026-12-03", 100000, 40)])).toMatchObject({ quantity: 60, cost_cents: 180000, realized_cents: -20000 });
  });

  it("leaves no cost behind when everything is sold in pieces that do not divide", () => {
    // 3 for R$ 100,00: R$ 33,33, then half of R$ 66,67, then the rest.
    const p = stock([buy("2026-12-01", 10000, 3), sell("2026-12-02", 4000, 1), sell("2026-12-03", 4000, 1), sell("2026-12-04", 4000, 1)]);
    expect(p).toMatchObject({ quantity: 0, cost_cents: 0, realized_cents: 2000, closed: true });
    expect(p.gains.get(1)).toBe(667);
    expect([...p.gains.values()].reduce((a, b) => a + b, 0)).toBe(2000);
  });

  it("refuses to sell more than there is", () => {
    const moves = [buy("2026-12-01", 300000, 100), sell("2026-12-02", 310000, 101)];
    expect(() => stock(moves)).toThrow(PositionFailure);
    expect(() => stock(moves)).toThrow("more_than_held");
    expect(() => stock([buy("2026-12-01", 100, 1), sell("2026-12-02", 100, 0.6), sell("2026-12-03", 100, 0.5)])).toThrow("more_than_held");
  });

  it("refuses to sell before buying, or after everything is gone", () => {
    expect(() => stock([sell("2026-12-01", 1000, 1), buy("2026-12-02", 1000, 1)])).toThrow("nothing_held");
    expect(() => stock([buy("2026-12-01", 1000, 1), sell("2026-12-02", 1000, 1), sell("2026-12-03", 1000, 1)])).toThrow("nothing_held");
  });

  it("follows the order of the list on the same day", () => {
    expect(stock([buy("2026-12-01", 1000, 1), sell("2026-12-01", 1500, 1)])).toMatchObject({ quantity: 0, realized_cents: 500, closed: true });
    expect(() => stock([sell("2026-12-01", 1500, 1), buy("2026-12-01", 1000, 1)])).toThrow("nothing_held");
    // Buying at R$ 20,00 after the sell does not change what the sell cost.
    expect(stock([buy("2026-12-01", 2000, 2), sell("2026-12-01", 1500, 1), buy("2026-12-01", 2000, 1)])).toMatchObject({ quantity: 2, cost_cents: 3000, realized_cents: 500 });
  });

  it("keeps 8 decimals of a coin", () => {
    const coin = [buy("2026-12-01", 600000, 0.12345678), buy("2026-12-02", 1, 0.00000001)];
    expect(stock(coin, END, "crypto").quantity).toBe(0.12345679);
    expect(stock([...coin, sell("2026-12-03", 700000, 0.12345679)], END, "crypto")).toMatchObject({ quantity: 0, cost_cents: 0, realized_cents: 99999, closed: true });
    expect(stock([...coin, sell("2026-12-03", 700000, 0.12345678)], END, "crypto")).toMatchObject({ quantity: 0.00000001, closed: false });
  });

  it("does not leave dust from adding fractions", () => {
    expect(stock([buy("2026-12-01", 100, 0.1), buy("2026-12-01", 200, 0.2), sell("2026-12-02", 330, 0.3)], END, "crypto")).toMatchObject({ quantity: 0, cost_cents: 0, realized_cents: 30, closed: true });
    expect(roundQuantity(0.1 + 0.2)).toBe(0.3);
    expect(roundQuantity(0.000000004)).toBe(0);
  });

  it("adds dividends without touching the cost or the gain", () => {
    expect(stock([buy("2026-12-01", 300000, 100), dividend("2026-12-02", 1234), dividend("2026-12-03", 66)])).toMatchObject({ quantity: 100, cost_cents: 300000, dividends_cents: 1300, realized_cents: 0 });
  });

  it("starts a new average price when it is bought again after closing", () => {
    const p = stock([buy("2026-12-01", 300000, 100), sell("2026-12-02", 350000, 100), buy("2026-12-03", 80000, 20)]);
    expect(p).toMatchObject({ quantity: 20, cost_cents: 80000, realized_cents: 50000, closed: false });
  });

  it("leaves out the moves after the date asked, keeping the others by their place in the list", () => {
    const moves = [buy("2026-12-01", 1000, 1), dividend("2026-12-02", 10), buy("2026-12-03", 3000, 1), sell("2026-12-04", 2500, 1)];
    expect(stock(moves, "2026-12-01")).toMatchObject({ quantity: 1, cost_cents: 1000, dividends_cents: 0 });
    expect(stock(moves, "2026-12-03")).toMatchObject({ quantity: 2, cost_cents: 4000, realized_cents: 0 });
    expect([...stock(moves).gains]).toEqual([[3, 500]]);
  });
});

describe("positionOf renda fixa", () => {
  /** 10% on the first day and nothing after, so every value is a round number. */
  const cdi: Rate[] = [
    { date: "2026-12-07", value: 0.1 },
    { date: "2026-12-08", value: 0 },
  ];
  const fixed = (moves: Move[], until = END, t = terms("cdi")) => positionOf("fixed", t, moves, rates({ cdi }), until);

  it("grows each deposit from its own day", () => {
    const moves = [buy("2026-12-07", 100000), buy("2026-12-08", 50000)];
    expect(fixed(moves, "2026-12-07")).toMatchObject({ cost_cents: 100000, value_cents: 100000 });
    expect(fixed(moves)).toMatchObject({ quantity: 0, cost_cents: 150000, value_cents: 160000, closed: false });
  });

  it("takes the cost out in proportion on a partial redemption", () => {
    // Half of R$ 1.100,00 is half of the R$ 1.000,00 put in.
    const p = fixed([buy("2026-12-07", 100000), sell("2026-12-08", 55000)]);
    expect(p).toMatchObject({ cost_cents: 50000, value_cents: 55000, realized_cents: 5000, closed: false });
    expect([...p.gains]).toEqual([[1, 5000]]);
    // A quarter of R$ 1.600,00, over two deposits.
    expect(fixed([buy("2026-12-07", 100000), buy("2026-12-08", 50000), sell("2026-12-09", 40000)])).toMatchObject({ cost_cents: 112500, value_cents: 120000, realized_cents: 2500 });
  });

  it("keeps growing only on what is left", () => {
    const later: Rate[] = [...cdi, { date: "2026-12-09", value: 0.2 }, { date: "2026-12-10", value: 0 }];
    expect(positionOf("fixed", terms("cdi"), [buy("2026-12-07", 100000), sell("2026-12-08", 55000)], rates({ cdi: later }), END)).toMatchObject({ cost_cents: 50000, value_cents: 66000 });
  });

  it("keeps the quantity at 0 after a partial redemption", () => {
    // Followed by value: the cents redeemed are not a quantity.
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-08", 55000)]).quantity).toBe(0);
    expect(positionOf("fund", null, [buy("2026-12-07", 100000), sell("2026-12-08", 40000)], NO_RATES, END).quantity).toBe(0);
  });

  it("closes when more than the estimate is redeemed", () => {
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-08", 120000)])).toMatchObject({ cost_cents: 0, value_cents: 0, realized_cents: 20000, closed: true });
  });

  it("closes when the sell says so, even below the estimate", () => {
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-08", 107000, null, true)])).toMatchObject({ cost_cents: 0, value_cents: 0, realized_cents: 7000, closed: true });
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-08", 107000)])).toMatchObject({ value_cents: 3000, closed: false });
  });

  it("closes when exactly the value shown is redeemed", () => {
    // R$ 1.000,00 at 10% is shown as R$ 1.100,00; in floating point it is a hair above it.
    const p = fixed([buy("2026-12-07", 100000), sell("2026-12-08", 110000)]);
    expect(p).toMatchObject({ cost_cents: 0, value_cents: 0, realized_cents: 10000, closed: true });
  });

  it("can be redeemed on the day of the deposit", () => {
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-07", 100000)])).toMatchObject({ realized_cents: 0, closed: true });
  });

  it("goes on from a value informed by hand", () => {
    const p = fixed([buy("2026-12-01", 80000), worth("2026-12-07", 90000)]);
    expect(p).toMatchObject({ cost_cents: 80000, value_cents: 99000, realized_cents: 0 });
  });

  it("starts again after closing", () => {
    expect(fixed([buy("2026-12-07", 100000), sell("2026-12-08", 115000), buy("2026-12-09", 70000)])).toMatchObject({ cost_cents: 70000, value_cents: 70000, realized_cents: 15000, closed: false });
  });

  it("refuses to redeem before the deposit or after closing", () => {
    expect(() => fixed([sell("2026-12-07", 100), buy("2026-12-07", 100)])).toThrow("nothing_held");
    expect(() => fixed([buy("2026-12-07", 100000), sell("2026-12-08", 120000), sell("2026-12-09", 1)])).toThrow("nothing_held");
  });
});

describe("positionOf with the cost of a sell fixed", () => {
  const fixedSell = (date: string, amount_cents: number, quantity: number | null, cost_out_cents: number): Move => ({ kind: "sell", date, amount_cents, quantity, cost_out_cents });

  it("takes out the cost of the note instead of working it out", () => {
    // The average would take out R$ 1.200,00.
    const p = positionOf("stock", null, [buy("2026-12-01", 300000, 100), fixedSell("2026-12-03", 140000, 40, 100000)], NO_RATES, END);
    expect(p).toMatchObject({ quantity: 60, cost_cents: 200000, realized_cents: 40000 });
    expect([...p.gains]).toEqual([[1, 40000]]);
  });

  it("keeps the gain of a redemption when the rates change", () => {
    const moves = [buy("2026-12-07", 100000), fixedSell("2026-12-08", 55000, null, 50000)];
    const at = (value: number) => positionOf("fixed", terms("cdi"), moves, rates({ cdi: [{ date: "2026-12-07", value }, { date: "2026-12-08", value: 0 }] }), END);
    expect(at(0.1)).toMatchObject({ cost_cents: 50000, realized_cents: 5000, value_cents: 55000 });
    expect(at(0.2)).toMatchObject({ cost_cents: 50000, realized_cents: 5000 });
    expect(at(0)).toMatchObject({ cost_cents: 50000, realized_cents: 5000, value_cents: 45000 });
    // R$ 1.050,00 of R$ 1.100,00 redeemed; revised to R$ 1.000,00 nothing is left, yet the gain stays and so does the cost the
    // account still holds: the position stays open with a loss, so the account and the portfolio keep telling the same story.
    const most = [buy("2026-12-07", 100000), fixedSell("2026-12-08", 105000, null, 95455)];
    expect(positionOf("fixed", terms("cdi"), most, rates({ cdi: [{ date: "2026-12-07", value: 0 }] }), END)).toMatchObject({ realized_cents: 9545, value_cents: 0, cost_cents: 4545, closed: false });
  });

  it("never throws for a sell whose cost is fixed", () => {
    const moves = [buy("2026-12-07", 100000), fixedSell("2026-12-08", 100000, null, 99000), fixedSell("2026-12-09", 1000, null, 1000)];
    expect(() => positionOf("fixed", terms("cdi"), moves, NO_RATES, END)).not.toThrow();
    expect(positionOf("fixed", terms("cdi"), moves, NO_RATES, END)).toMatchObject({ cost_cents: 0, realized_cents: 1000, closed: true });
    expect(() => positionOf("stock", null, [buy("2026-12-01", 1000, 1), fixedSell("2026-12-02", 3000, 2, 1000)], NO_RATES, END)).not.toThrow();
  });

  it("closes when the fixed cost takes all that is left", () => {
    expect(positionOf("stock", null, [buy("2026-12-01", 3000, 3), fixedSell("2026-12-02", 1000, 1, 3000)], NO_RATES, END)).toMatchObject({ quantity: 0, cost_cents: 0, closed: true, realized_cents: -2000 });
  });
});

describe("positionOf funds", () => {
  const fund = (moves: Move[], until = END) => positionOf("fund", null, moves, NO_RATES, until);

  it("is worth what was put in until a value is informed", () => {
    expect(fund([buy("2026-01-05", 100000)])).toMatchObject({ cost_cents: 100000, value_cents: 100000, closed: false });
    const valued = [buy("2026-01-05", 100000), worth("2026-06-01", 120000)];
    expect(fund(valued, "2026-05-31").value_cents).toBe(100000);
    expect(fund(valued)).toMatchObject({ cost_cents: 100000, value_cents: 120000, realized_cents: 0 });
  });

  it("adds buys and takes sells from the value informed", () => {
    const moves = [buy("2026-01-05", 100000), worth("2026-06-01", 120000), buy("2026-07-01", 30000)];
    expect(fund(moves)).toMatchObject({ cost_cents: 130000, value_cents: 150000 });
    // Half of it.
    expect(fund([...moves, sell("2026-08-01", 75000)])).toMatchObject({ cost_cents: 65000, value_cents: 75000, realized_cents: 10000 });
    // A newer value replaces what was there, not what was paid.
    expect(fund([...moves, sell("2026-08-01", 75000), worth("2026-09-01", 60000)])).toMatchObject({ cost_cents: 65000, value_cents: 60000, realized_cents: 10000 });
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
