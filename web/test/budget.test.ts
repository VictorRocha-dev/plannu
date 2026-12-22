import { describe, expect, it } from "vitest";
import { nextColor, PART_COLORS, PART_PRESETS, placeOfRow, suggestAmounts, type BudgetPlace, type BudgetRow } from "@/domain/budget";

const reais = (value: number) => value * 100;

const DAILY = "2";

describe("placeOfRow", () => {
  it.each<[string, BudgetRow, BudgetPlace]>([
    ["a part", { budget_rule: "part", budget_part_id: DAILY }, DAILY],
    ["Livre", { budget_rule: "free", budget_part_id: null }, "free"],
    ["no part", { budget_rule: null, budget_part_id: null }, null],
    ["no part when the columns are missing", {}, null],
  ])("reads %s", (_, row, place) => {
    expect(placeOfRow(row)).toBe(place);
  });
});

describe("nextColor", () => {
  it("gives the first color not used yet", () => {
    expect(nextColor([])).toBe(PART_COLORS[0]);
    expect(nextColor([PART_COLORS[0], PART_COLORS[2]])).toBe(PART_COLORS[1]);
  });

  it("repeats the colors evenly after the last one", () => {
    const used: string[] = [];
    for (let i = 0; i < 12; i++) used.push(nextColor(used));
    expect(used).toEqual([...PART_COLORS, ...PART_COLORS.slice(0, 5)]);
  });
});

describe("PART_PRESETS", () => {
  it("leaves 5% in Livre", () => {
    expect(PART_PRESETS.reduce((sum, p) => sum + p.percent, 0)).toBe(95);
  });
});

describe("suggestAmounts", () => {
  const suggest = (total: number, taken: number, percents: number[]) => suggestAmounts(reais(total), reais(taken), percents).map((cents) => cents / 100);
  const presets = PART_PRESETS.map((p) => p.percent);

  it("gives each part its percentage when they fit", () => {
    expect(suggest(5000, 0, presets)).toEqual([2500, 1000, 750, 500]);
    expect(suggest(5000, 2500, [20, 15])).toEqual([1000, 750]);
  });

  it("keeps the percentages that take exactly what is left", () => {
    expect(suggest(5000, 2500, [30, 20])).toEqual([1500, 1000]);
  });

  it("shrinks the parts together when they do not fit", () => {
    // 1.000 are left for 2.000: half of each.
    expect(suggest(5000, 4000, [30, 10])).toEqual([750, 250]);
  });

  it("suggests zero when nothing is left", () => {
    expect(suggest(5000, 5000, [50, 20])).toEqual([0, 0]);
    expect(suggest(5000, 6000, [50, 20])).toEqual([0, 0]);
    expect(suggest(0, 0, [50, 20])).toEqual([0, 0]);
    expect(suggest(5000, 0, [])).toEqual([]);
  });

  it("rounds down to a step that follows the size of the total", () => {
    expect(suggest(1230, 0, [50])).toEqual([600]);
    expect(suggest(999, 0, [50])).toEqual([490]);
    expect(suggest(199, 0, [50])).toEqual([99]);
  });

  it("does not lose a step to the floating point", () => {
    // 0.57 * 100 and 30 * (2.600 / 120) fall just below the exact value.
    expect(suggest(100, 0, [7, 29, 57])).toEqual([7, 29, 57]);
    expect(suggest(2600, 0, [30, 40, 50])).toEqual([650, 850, 1050]);
  });

  it("never passes what is left of the total", () => {
    for (const total of [1, 37, 199.99, 200, 999.99, 1000, 1730, 4411.17, 8800]) {
      for (const share of [0, 0.33, 0.5, 0.9, 1]) {
        const cents = Math.round(total * 100);
        const taken = Math.round(cents * share);
        for (const percents of [presets, [100], [33, 33, 34], [50, 50, 50], Array(12).fill(20)]) {
          const amounts = suggestAmounts(cents, taken, percents);
          expect(amounts.reduce((sum, v) => sum + v, 0)).toBeLessThanOrEqual(cents - taken);
          expect(amounts.every((v) => Number.isInteger(v) && v >= 0)).toBe(true);
        }
      }
    }
  });
});
