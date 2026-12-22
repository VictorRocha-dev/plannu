import { describe, expect, it } from "vitest";
import { categoryFamily, categoryReportHref, sharePercent, topSlices } from "@/features/overview/top-expenses";

describe("topSlices", () => {
  it("splits the ring by share, in the order of the rows", () => {
    const slices = topSlices([
      { id: "1", total: 5000 },
      { id: null, total: 3000 },
      { id: "2", total: 2000 },
    ]);
    expect(slices.map((s) => [s.id, s.share, s.from, s.to])).toEqual([
      ["1", 0.5, 0, 0.5],
      [null, 0.3, 0.5, 0.8],
      ["2", 0.2, 0.8, 1],
    ]);
  });

  it("is empty when nothing was spent", () => {
    expect(topSlices([])).toEqual([]);
    expect(topSlices([{ id: "1", total: 0 }])).toEqual([]);
  });

  it("gives a single category the whole ring", () => {
    expect(topSlices([{ id: "7", total: 123 }])).toEqual([{ id: "7", total: 123, share: 1, from: 0, to: 1 }]);
  });
});

describe("sharePercent", () => {
  it("rounds to whole percents, as the list shows them", () => {
    expect(sharePercent(0.3249)).toBe("32%");
    expect(sharePercent(0.326)).toBe("33%");
    expect(sharePercent(1)).toBe("100%");
  });
});

describe("categoryFamily", () => {
  const categories = [
    { id: "1", parent_id: null },
    { id: "2", parent_id: "1" },
    { id: "3", parent_id: "1" },
    { id: "4", parent_id: null },
    { id: "5", parent_id: "4" },
  ];

  it("takes the category and its subcategories", () => {
    expect(categoryFamily("1", categories)).toEqual(["1", "2", "3"]);
    expect(categoryFamily("4", categories)).toEqual(["4", "5"]);
  });

  it("keeps a category without children (or no longer listed) by itself", () => {
    expect(categoryFamily("2", categories)).toEqual(["2"]);
    expect(categoryFamily("99", categories)).toEqual(["99"]);
  });

  it("stands for the lançamentos without category with null", () => {
    expect(categoryFamily(null, categories)).toEqual([null]);
  });
});

describe("categoryReportHref", () => {
  it("filters Relatórios by the categories of the month", () => {
    expect(categoryReportHref("2026-12", ["1", "2", "3"])).toBe("/relatorios?mes=2026-12&cat=1,2,3");
  });

  it("opens the whole month when there is no category to filter by", () => {
    expect(categoryReportHref("2026-12", [null])).toBe("/relatorios?mes=2026-12");
  });
});
