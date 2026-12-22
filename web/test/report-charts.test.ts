import { describe, expect, it } from "vitest";
import type { FlowRow, ReportSection } from "@/domain/reports";
import { axisMoney, niceTicks } from "@/features/reports/chartMath";
import { scaleOf } from "@/features/reports/chartParts";
import { flowTotals, tagPalette } from "@/features/reports/series";

describe("value axis", () => {
  it("uses round steps that cover the values and zero", () => {
    expect(niceTicks(0, 702622)).toEqual([0, 200000, 400000, 600000, 800000]);
    expect(niceTicks(-64718, 316232)).toEqual([-100000, 0, 100000, 200000, 300000, 400000]);
    expect(niceTicks(0, 0)).toEqual([0, 1]);
  });
  it("puts the highest tick at the top", () => {
    const at = scaleOf([-100, 0, 100, 300]);
    expect([at(300), at(0), at(-100)]).toEqual([0, 75, 100]);
  });
  it("shortens the labels", () => {
    expect([0, 50000, 250000, -100000, 150000000].map(axisMoney)).toEqual(["R$ 0", "R$ 500", "R$ 2,5 mil", "-R$ 1 mil", "R$ 1,5 mi"]);
  });
});

it("totals the periods and keeps the last balance", () => {
  const row = (income: number, expense: number, balance: number): FlowRow => ({ key: "k", label: "l", income, expense, result: income + expense, balance });
  expect(flowTotals([row(145545, -260456, 554098), row(400001, -251477, 702622)])).toEqual({ income: 545546, expense: -511933, result: 33613, balance: 702622 });
  expect(flowTotals([]).balance).toBe(0);
});

it("gives a tag the same color in both sections", () => {
  const group = (key: string) => ({ key, name: key, color: "0", icon: null, total: 1, share: 1, children: [] });
  const sections: ReportSection[] = [{ kind: "expense", total: 2, groups: [group("a"), group("b")] }, { kind: "income", total: 1, groups: [group("b")] }];
  const paint = tagPalette(sections);
  expect(paint(sections[1].groups[0])).toBe(paint(sections[0].groups[1]));
  expect(paint(sections[0].groups[0])).not.toBe(paint(sections[0].groups[1]));
});
