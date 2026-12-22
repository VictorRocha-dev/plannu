import { describe, expect, it } from "vitest";
import { groupShares, highlights, priceAt, type PricePoint } from "@/domain/portfolio";

// Calendar used below: 2026-12-01 is a Tuesday, 2026-12-07 a Monday and 2026-12-11 a Friday.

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
