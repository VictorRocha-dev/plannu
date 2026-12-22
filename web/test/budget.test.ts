import { describe, expect, it } from "vitest";
import { budgetMonth, nextColor, PART_COLORS, PART_PRESETS, placeOfRow, suggestAmounts, type BudgetEntry, type BudgetPlace, type BudgetPlan, type BudgetRow } from "@/domain/budget";

const reais = (value: number) => value * 100;

const FIXED = "1";
const DAILY = "2";
const SAVING = "3";

/** R$ 8.800 in three parts, which leaves R$ 2.000 in "Livre". */
const plan: BudgetPlan = {
  total_cents: reais(8800),
  parts: [
    { id: FIXED, name: "Contas fixas", icon: "home", color: PART_COLORS[0], kind: "spending", amount_cents: reais(4000) },
    { id: DAILY, name: "Dia a dia", icon: "cart", color: PART_COLORS[1], kind: "spending", amount_cents: reais(2000) },
    { id: SAVING, name: "Guardar", icon: "piggy", color: PART_COLORS[2], kind: "saving", amount_cents: reais(800) },
  ],
};

const spent = (place: BudgetPlace, value: number, pending = 0): BudgetEntry => ({
  budget_rule: place === null || place === "free" ? place : "part",
  budget_part_id: place === null || place === "free" ? null : place,
  cents: reais(value),
  pending_cents: reais(pending),
});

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

describe("budgetMonth", () => {
  it("leaves in Livre the total minus the limits", () => {
    const month = budgetMonth(plan, [], 0);
    expect(month.total_cents).toBe(reais(8800));
    expect(month.parts.map((p) => [p.id, p.color, p.limit_cents, p.used_cents, p.left_cents, p.over_cents])).toEqual([
      [FIXED, PART_COLORS[0], reais(4000), 0, reais(4000), 0],
      [DAILY, PART_COLORS[1], reais(2000), 0, reais(2000), 0],
      [SAVING, PART_COLORS[2], reais(800), 0, reais(800), 0],
    ]);
    expect(month.free).toEqual({ limit_cents: reais(2000), used_cents: 0, pending_cents: 0, left_cents: reais(2000), over_cents: 0, covered_cents: 0 });
    expect(month.available_cents).toBe(reais(8000));
    expect(month.unplaced_cents).toBe(0);
  });

  it("adds up the entries of each place", () => {
    const month = budgetMonth(plan, [spent(FIXED, 1000), spent(FIXED, 200), spent(DAILY, 300), spent("free", 50), spent("free", 25)], 0);
    expect(month.parts.map((p) => p.used_cents)).toEqual([reais(1200), reais(300), 0]);
    expect(month.free.used_cents).toBe(reais(75));
  });

  it("keeps the spending in no part out of every other figure", () => {
    const { unplaced_cents, ...figures } = budgetMonth(plan, [spent(FIXED, 1000), spent(null, 900, 900), spent(null, 100)], 0);
    expect(unplaced_cents).toBe(reais(1000));
    expect({ ...figures, unplaced_cents: 0 }).toEqual(budgetMonth(plan, [spent(FIXED, 1000)], 0));
  });

  it("takes from Livre what a part spends past its limit", () => {
    const month = budgetMonth(plan, [spent(FIXED, 3000), spent(DAILY, 2300), spent("free", 400)], 0);
    expect(month.parts[1]).toMatchObject({ used_cents: reais(2300), left_cents: 0, over_cents: reais(300) });
    // 2.000 - 400 of its own - 300 of "Dia a dia".
    expect(month.free).toMatchObject({ limit_cents: reais(2000), used_cents: reais(400), covered_cents: reais(300), left_cents: reais(1300), over_cents: 0 });
  });

  it("is not over with the limit spent to the cent", () => {
    expect(budgetMonth(plan, [spent(DAILY, 2000)], 0).parts[1]).toMatchObject({ left_cents: 0, over_cents: 0 });
  });

  it("lets Livre go negative when the month passes the total", () => {
    const month = budgetMonth(plan, [spent(FIXED, 4100), spent(DAILY, 2300), spent("free", 2500)], 0);
    // 2.000 - 2.500 - 100 - 300.
    expect(month.free).toMatchObject({ left_cents: reais(-900), over_cents: reais(900), covered_cents: reais(400) });
    expect(month.available_cents).toBe(reais(-900));
  });

  it("fills the saving part with the reserve and its own expenses, and never marks it as over", () => {
    expect(budgetMonth(plan, [spent(SAVING, 100)], reais(300)).parts[2]).toMatchObject({ used_cents: reais(400), left_cents: reais(400), over_cents: 0 });

    const beyond = budgetMonth(plan, [spent(SAVING, 100)], reais(1500));
    expect(beyond.parts[2]).toMatchObject({ used_cents: reais(1600), left_cents: 0, over_cents: 0 });
    expect(beyond.free).toMatchObject({ covered_cents: 0, left_cents: reais(2000) });
  });

  it("ignores what went into the reserve when no part is for saving", () => {
    const month = budgetMonth({ ...plan, parts: plan.parts.slice(0, 2) }, [], reais(300));
    expect(month.parts.map((p) => p.used_cents)).toEqual([0, 0]);
    expect(month.free.left_cents).toBe(reais(2800));
  });

  it.each<[string, BudgetEntry[], number, number]>([
    // 8.800 - 800 - (3.000 + 1.500 + 400)
    ["every part within its limit", [spent(FIXED, 3000), spent(DAILY, 1500), spent("free", 400)], 0, 3100],
    // 8.800 - 800 - (3.000 + 2.300 + 400)
    ["a part past its limit", [spent(FIXED, 3000), spent(DAILY, 2300), spent("free", 400)], 0, 2300],
    // 8.800 - 800 - (3.000 + 2.300 + 2.500)
    ["Livre negative, with room in a part", [spent(FIXED, 3000), spent(DAILY, 2300), spent("free", 2500)], 0, 200],
    // The savings limit is already set aside, so neither the deposits nor its own expenses count again.
    ["money saved", [spent(FIXED, 3000), spent(SAVING, 100)], 300, 5000],
  ])("has available the total minus the savings limit and the spending: %s", (_, entries, saved, available) => {
    expect(budgetMonth(plan, entries, reais(saved)).available_cents).toBe(reais(available));
  });

  it("tells what is still to be paid in each place", () => {
    const month = budgetMonth(plan, [spent(FIXED, 1500, 1500), spent(FIXED, 200, 50), spent(DAILY, 100), spent("free", 80, 30)], 0);
    expect(month.parts.map((p) => p.pending_cents)).toEqual([reais(1550), 0, 0]);
    expect(month.parts[0].used_cents).toBe(reais(1700));
    expect(month.free).toMatchObject({ used_cents: reais(80), pending_cents: reais(30) });
  });

  it("uses the values of the month in place of the plan, zero included", () => {
    const month = budgetMonth(plan, [spent(FIXED, 4200)], 0, { total_cents: reais(10000), amounts: { [FIXED]: reais(4500), [DAILY]: reais(2000), [SAVING]: 0 } });
    expect(month.total_cents).toBe(reais(10000));
    expect(month.parts.map((p) => p.limit_cents)).toEqual([reais(4500), reais(2000), 0]);
    expect(month.parts[0]).toMatchObject({ left_cents: reais(300), over_cents: 0 });
    expect(month.free.limit_cents).toBe(reais(3500));
    // 10.000 - 0 - 4.200
    expect(month.available_cents).toBe(reais(5800));
  });

  it("gives no limit to a part the month did not have", () => {
    const month = budgetMonth(plan, [], 0, { total_cents: reais(5000), amounts: { [FIXED]: reais(4000) } });
    expect(month.parts.map((p) => p.limit_cents)).toEqual([reais(4000), 0, 0]);
    expect(month.free.limit_cents).toBe(reais(1000));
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
