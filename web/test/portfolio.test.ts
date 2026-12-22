import { describe, expect, it } from "vitest";
import { NO_RATES, type Move, type Rate, type Rates } from "@/domain/investments";
import { groupShares, highlights, portfolioSeries, priceAt, seriesChange, type PricePoint, type SeriesHolding, type SeriesPoint } from "@/domain/portfolio";

// Calendar used below: 2026-12-01 is a Tuesday, 2026-12-07 a Monday and 2026-12-11 a Friday.

const buy = (date: string, amount_cents: number, quantity: number | null = null): Move => ({ kind: "buy", date, amount_cents, quantity });
const sell = (date: string, amount_cents: number, quantity: number | null = null): Move => ({ kind: "sell", date, amount_cents, quantity });
const stock = (key: string, ...moves: Move[]): SeriesHolding => ({ key, class: "stock", terms: null, moves });
const prices = (entries: Record<string, [string, number][]>) => new Map(Object.entries(entries).map(([key, list]) => [key, list.map(([at, price]): PricePoint => ({ at, price }))]));
/** `flow_cents`: buys minus sells up to that moment. */
const point = (at: string, value_cents: number, cost_cents: number, flow_cents: number): SeriesPoint => ({ at, value_cents, cost_cents, flow_cents });

describe("priceAt", () => {
  const daily: PricePoint[] = [
    { at: "2026-12-09", price: 10 },
    { at: "2026-12-11", price: 12 },
  ];

  it("takes the last price at or before the moment, and null before the first one", () => {
    expect(priceAt(daily, "2026-12-08")).toBeNull();
    expect(priceAt(daily, "2026-12-09")).toBe(10);
    expect(priceAt(daily, "2026-12-10")).toBe(10);
    expect(priceAt(daily, "2026-12-11")).toBe(12);
    expect(priceAt(daily, "2026-12-31")).toBe(12);
    expect(priceAt([], "2026-12-11")).toBeNull();
  });

  it("works with moments of the day", () => {
    const intraday: PricePoint[] = [
      { at: "2026-12-14T13:00:00.000Z", price: 10 },
      { at: "2026-12-14T13:05:00.000Z", price: 11 },
    ];
    expect(priceAt(intraday, "2026-12-14T12:59:59.000Z")).toBeNull();
    expect(priceAt(intraday, "2026-12-14T13:03:00.000Z")).toBe(10);
    expect(priceAt(intraday, "2026-12-14T13:05:00.000Z")).toBe(11);
    // A close of a day is known at any moment of that day.
    expect(priceAt(daily, "2026-12-11T15:00:00.000Z")).toBe(12);
  });
});

describe("portfolioSeries and seriesChange", () => {
  it("values a paper by quantity times price", () => {
    const points = portfolioSeries([stock("a", buy("2026-12-01", 100000, 10))], prices({ a: [["2026-12-01", 100], ["2026-12-05", 110]] }), ["2026-12-01", "2026-12-05"], NO_RATES);
    expect(points).toEqual([point("2026-12-01", 100000, 100000, 100000), point("2026-12-05", 110000, 100000, 100000)]);
    expect(seriesChange(points)).toEqual({ cents: 10000, ratio: 0.1 });
  });

  it("does not count a buy in the middle of the range as a gain", () => {
    const holding = stock("a", buy("2026-12-01", 10000, 10), buy("2026-12-03", 10000, 10));
    const flat = portfolioSeries([holding], prices({ a: [["2026-12-01", 10], ["2026-12-03", 10], ["2026-12-05", 10]] }), ["2026-12-01", "2026-12-03", "2026-12-05"], NO_RATES);
    expect(flat).toEqual([point("2026-12-01", 10000, 10000, 10000), point("2026-12-03", 20000, 20000, 20000), point("2026-12-05", 20000, 20000, 20000)]);
    expect(seriesChange(flat)).toEqual({ cents: 0, ratio: 0 });

    // 20 shares going from 10 to 11 earned 2000; the 10000 of the second buy is not a gain.
    const up = portfolioSeries([holding], prices({ a: [["2026-12-01", 10], ["2026-12-03", 10], ["2026-12-05", 11]] }), ["2026-12-01", "2026-12-03", "2026-12-05"], NO_RATES);
    // The base is what was there at the start plus what was put in: 10000 + 10000.
    expect(seriesChange(up)).toEqual({ cents: 2000, ratio: 0.1 });
  });

  it("follows a sell inside the range: value and cost of what is left", () => {
    const holding = stock("a", buy("2026-12-01", 10000, 10), sell("2026-12-03", 6000, 5));
    const points = portfolioSeries([holding], prices({ a: [["2026-12-01", 10], ["2026-12-03", 12], ["2026-12-05", 12]] }), ["2026-12-01", "2026-12-03", "2026-12-05"], NO_RATES);
    // 6000 taken out of the 10000 put in leaves a flow of 4000.
    expect(points).toEqual([point("2026-12-01", 10000, 10000, 10000), point("2026-12-03", 6000, 5000, 4000), point("2026-12-05", 6000, 5000, 4000)]);
  });

  it("takes out of the change only the money of a sell at the price it was bought", () => {
    const holding = stock("a", buy("2026-12-01", 10000, 10), sell("2026-12-03", 5000, 5));
    const points = portfolioSeries([holding], prices({ a: [["2026-12-01", 10], ["2026-12-05", 10]] }), ["2026-12-01", "2026-12-03", "2026-12-05"], NO_RATES);
    expect(seriesChange(points)).toEqual({ cents: 0, ratio: 0 });
  });

  it("keeps the gain taken by a sell inside the range", () => {
    // 10 shares bought at 10, the price goes to 12, 5 are sold for 6000 and 5 stay worth 6000.
    // Earned: 6000 received + 6000 held - 10000 paid = 2000. Money taken out (6000) is left out, not its cost (5000).
    const holding = stock("a", buy("2026-12-01", 10000, 10), sell("2026-12-03", 6000, 5));
    const points = portfolioSeries([holding], prices({ a: [["2026-12-01", 10], ["2026-12-03", 12], ["2026-12-05", 12]] }), ["2026-12-01", "2026-12-03", "2026-12-05"], NO_RATES);
    expect(seriesChange(points)).toEqual({ cents: 2000, ratio: 0.2 });
  });

  it("counts a quoted investment with no history by its cost", () => {
    const points = portfolioSeries(
      [stock("a", buy("2026-12-01", 100000, 10)), stock("b", buy("2026-12-01", 50000, 5))],
      prices({ a: [["2026-12-01", 100], ["2026-12-05", 110]] }),
      ["2026-12-01", "2026-12-05"],
      NO_RATES,
    );
    expect(points).toEqual([point("2026-12-01", 150000, 150000, 150000), point("2026-12-05", 160000, 150000, 150000)]);
  });

  it("counts by cost the moments before the first price, then follows the price", () => {
    const points = portfolioSeries([stock("a", buy("2026-12-01", 10000, 10))], prices({ a: [["2026-12-03", 11]] }), ["2026-12-01", "2026-12-02", "2026-12-03"], NO_RATES);
    expect(points.map((p) => p.value_cents)).toEqual([10000, 10000, 11000]);
  });

  it("is empty before the first move", () => {
    const points = portfolioSeries([stock("a", buy("2026-12-03", 10000, 10))], prices({ a: [["2026-12-01", 9], ["2026-12-03", 10]] }), ["2026-12-01", "2026-12-03"], NO_RATES);
    expect(points).toEqual([point("2026-12-01", 0, 0, 0), point("2026-12-03", 10000, 10000, 10000)]);
  });

  it("grows renda fixa across the points", () => {
    const cdi: Rate[] = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07"].map((date) => ({ date, value: 0.001 }));
    const rates: Rates = { ...NO_RATES, cdi };
    const cdb: SeriesHolding = { key: "f", class: "fixed", terms: { index: "cdi", rate: 1, maturity: null }, moves: [buy("2026-12-01", 100000)] };
    const points = portfolioSeries([cdb], new Map(), ["2026-12-01", "2026-12-03", "2026-12-08"], rates);
    // Two business days to 12-03 and five to 12-08.
    expect(points).toEqual([
      point("2026-12-01", 100000, 100000, 100000),
      point("2026-12-03", Math.round(100000 * 1.001 ** 2), 100000, 100000),
      point("2026-12-08", Math.round(100000 * 1.001 ** 5), 100000, 100000),
    ]);
    const earned = Math.round(100000 * 1.001 ** 5) - 100000;
    expect(seriesChange(points)).toEqual({ cents: earned, ratio: earned / 100000 });
  });

  it("uses the moments of the day, and the moves of that day", () => {
    const holding = stock("a", buy("2026-12-11", 50000, 5), buy("2026-12-14", 50000, 5));
    const points = portfolioSeries(
      [holding],
      prices({ a: [["2026-12-14T13:00:00.000Z", 100], ["2026-12-14T14:00:00.000Z", 101]] }),
      ["2026-12-14T12:00:00.000Z", "2026-12-14T13:00:00.000Z", "2026-12-14T14:00:00.000Z"],
      NO_RATES,
    );
    expect(points).toEqual([
      point("2026-12-14T12:00:00.000Z", 100000, 100000, 100000),
      point("2026-12-14T13:00:00.000Z", 100000, 100000, 100000),
      point("2026-12-14T14:00:00.000Z", 101000, 100000, 100000),
    ]);
  });
});

describe("seriesChange", () => {
  it("has no change and no ratio with no points", () => {
    expect(seriesChange([])).toEqual({ cents: 0, ratio: null });
  });

  it("takes the money put in as the base when the first point is worth nothing", () => {
    expect(seriesChange([point("a", 0, 0, 0), point("b", 11000, 10000, 10000)])).toEqual({ cents: 1000, ratio: 0.1 });
  });

  it("adds the money put in to the base, and never takes out the money taken out", () => {
    // (30000 - 20000) - (25000 - 20000) = 5000 over 20000 + 5000.
    expect(seriesChange([point("a", 20000, 20000, 20000), point("b", 30000, 25000, 25000)])).toEqual({ cents: 5000, ratio: 0.2 });
    // (8000 - 20000) - (10000 - 20000) = -2000 over 20000 + 0.
    expect(seriesChange([point("a", 20000, 20000, 20000), point("b", 8000, 9000, 10000)])).toEqual({ cents: -2000, ratio: -0.1 });
  });

  it("looks only at the first and the last points", () => {
    expect(seriesChange([point("a", 10000, 10000, 10000), point("b", 50000, 10000, 10000), point("c", 11000, 10000, 10000)])).toEqual({ cents: 1000, ratio: 0.1 });
  });

  it("has no ratio when nothing was ever invested", () => {
    expect(seriesChange([point("a", 0, 0, 0), point("b", 0, 0, 0)])).toEqual({ cents: 0, ratio: null });
  });

  it("is zero over a single point", () => {
    expect(seriesChange([point("a", 10000, 9000, 9000)])).toEqual({ cents: 0, ratio: 0 });
  });
});

describe("highlights", () => {
  it("keeps the order given between ties, and leaves out zeros, nulls and what is not a number", () => {
    const items = [
      { id: "1", ratio: 0.1 },
      { id: "2", ratio: 0.1 },
      { id: "3", ratio: 0.2 },
      { id: "4", ratio: -0.1 },
      { id: "5", ratio: null },
      { id: "6", ratio: 0 },
      { id: "7", ratio: NaN },
      { id: "8", ratio: Infinity },
      { id: "9", ratio: -0.3 },
      { id: "10", ratio: -0.1 },
    ];
    expect(highlights(items)).toEqual({
      up: [
        { id: "3", ratio: 0.2 },
        { id: "1", ratio: 0.1 },
        { id: "2", ratio: 0.1 },
      ],
      down: [
        { id: "9", ratio: -0.3 },
        { id: "4", ratio: -0.1 },
        { id: "10", ratio: -0.1 },
      ],
    });
  });

  it("has nothing going down when all went up", () => {
    expect(highlights([{ id: "1", ratio: 0.05 }, { id: "2", ratio: 0.5 }])).toEqual({ up: [{ id: "2", ratio: 0.5 }, { id: "1", ratio: 0.05 }], down: [] });
  });

  it("is empty with only nulls", () => {
    expect(highlights([{ id: "1", ratio: null }])).toEqual({ up: [], down: [] });
  });

  it("takes three of each by default, or the size asked", () => {
    const items = [0.1, 0.2, 0.3, 0.4, -0.1, -0.2, -0.3, -0.4].map((ratio, i) => ({ id: String(i + 1), ratio }));
    expect(highlights(items).up.map((m) => m.id)).toEqual(["4", "3", "2"]);
    expect(highlights(items).down.map((m) => m.id)).toEqual(["8", "7", "6"]);
    expect(highlights(items, 1)).toEqual({ up: [{ id: "4", ratio: 0.4 }], down: [{ id: "8", ratio: -0.4 }] });
    expect(highlights(items, 0)).toEqual({ up: [], down: [] });
  });
});

describe("groupShares", () => {
  it("adds up each group, largest first, without the empty ones", () => {
    const shares = groupShares([
      { group: "Bancos", value_cents: 100 },
      { group: "Energia", value_cents: 300 },
      { group: "Bancos", value_cents: 200 },
      { group: "Varejo", value_cents: 0 },
      { group: "Saúde", value_cents: 400 },
    ]);
    expect(shares).toEqual([
      { group: "Saúde", value_cents: 400, share: 0.4 },
      { group: "Bancos", value_cents: 300, share: 0.3 },
      { group: "Energia", value_cents: 300, share: 0.3 },
    ]);
  });

  it("is empty when there is nothing", () => {
    expect(groupShares([])).toEqual([]);
    expect(groupShares([{ group: "Bancos", value_cents: 0 }])).toEqual([]);
  });
});
