import { describe, expect, it } from "vitest";
import {
  accruedYield,
  annualYield,
  DEFAULT_CDI_RATE,
  defaultMilestones,
  forecastReserve,
  isBusinessDay,
  MAX_MILESTONES,
  MAX_PLAN_MONTHS,
  milestonesOf,
  monthlyNeeded,
  monthsBetween,
  monthsToTarget,
  normalizeMilestones,
  projectReserve,
  yieldAlone,
  reachedMilestone,
  reserveMood,
  reserveProgress,
  type YieldKind,
} from "@/domain/reserve";

const reais = (value: number) => value * 100;

/** 1% a month, compounded: makes the expected values easy to work out by hand. */
const ONE_PERCENT_A_MONTH = 1.01 ** 12 - 1;

/** Unrounded balance after `months` deposits at 1% a month, as a plain loop. */
const balanceAt1Percent = (current: number, monthly: number, months: number) => {
  let balance = current;
  for (let i = 0; i < months; i++) balance = balance * 1.01 + monthly;
  return balance;
};

describe("defaultMilestones", () => {
  it.each<[number, number[]]>([
    [25000, [500, 1000, 2000, 3000, 5000, 7500, 10000, 12500, 15000, 17500, 20000, 22500, 25000]],
    [60000, [500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 55000, 60000]],
    [1000, [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]],
    [100, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]],
  ])("builds the steps of a %d reserve", (target, steps) => {
    expect(defaultMilestones(reais(target))).toEqual(steps.map(reais));
  });

  it("uses the target alone when it is too small to split", () => {
    expect(defaultMilestones(reais(100) - 1)).toEqual([reais(100) - 1]);
    expect(defaultMilestones(1)).toEqual([1]);
  });

  it("has no steps without a target", () => {
    expect(defaultMilestones(0)).toEqual([]);
    expect(defaultMilestones(-reais(100))).toEqual([]);
  });

  it("skips a step that sits right below the target", () => {
    expect(defaultMilestones(reais(10400)).slice(-3)).toEqual([8000, 9000, 10400].map(reais));
    expect(defaultMilestones(reais(10500)).slice(-3)).toEqual([9000, 10000, 10500].map(reais));
  });

  /** Every cent up to 300,00, then about 0,3% apart up to 50 million, which lands on odd values too. */
  const TARGETS = Array.from({ length: 30000 }, (_, i) => i + 1);
  for (let target = 30001; target <= reais(50000000); target = Math.ceil(target * 1.003)) TARGETS.push(target);
  for (let target = 500; target <= 1000000; target += 500) TARGETS.push(reais(target));

  /** Targets that break a rule, so a failure names them. */
  const breaking = (rule: (steps: number[], target: number) => boolean, targets = TARGETS) => targets.filter((target) => !rule(defaultMilestones(target), target)).slice(0, 5);
  /** Size of each step, as a share of the target. */
  const jumps = (steps: number[], target: number) => steps.map((v, i) => (v - (steps[i - 1] ?? 0)) / target);

  it("always goes up in whole positive cents and ends at the target", () => {
    expect(breaking((steps, target) => steps.at(-1) === target && steps.every((v, i) => Number.isInteger(v) && v > (steps[i - 1] ?? 0)))).toEqual([]);
  });

  it("never asks for a big jump", () => {
    const splittable = TARGETS.filter((target) => target >= reais(100));
    expect(breaking((steps, target) => jumps(steps, target).slice(0, -1).every((jump) => jump <= (target > reais(1000000) ? 0.2 : 0.12)), splittable)).toEqual([]);
    // The last one is longer when the step right below the target was skipped. Above a million the steps widen to stay few.
    expect(breaking((steps, target) => jumps(steps, target).at(-1)! <= (target > reais(1000000) ? 0.2 : 0.15), splittable)).toEqual([]);
  });

  it("fits in the steps a plan can have, for any target", () => {
    expect(breaking((steps) => steps.length <= MAX_MILESTONES)).toEqual([]);
  });
});

describe("milestones", () => {
  const plan = { milestones: [reais(1000), reais(2000)], target_cents: reais(3000) };
  const states = (current: number) => milestonesOf(plan, current).map((m) => m.state);

  it("sorts custom steps, drops repeated and out of range ones and adds the target", () => {
    expect(normalizeMilestones([5000, 1000, 5000, 0, -10, 10000, 20000], 10000)).toEqual([1000, 5000, 10000]);
  });

  it("reaches a step exactly at its value, not one cent before", () => {
    expect(states(0)).toEqual(["current", "locked", "locked"]);
    expect(states(reais(1000) - 1)).toEqual(["current", "locked", "locked"]);
    expect(states(reais(1000))).toEqual(["reached", "current", "locked"]);
    expect(states(reais(3000) - 1)).toEqual(["reached", "reached", "current"]);
    expect(states(reais(3000))).toEqual(["reached", "reached", "reached"]);
    expect(states(reais(9000))).toEqual(["reached", "reached", "reached"]);
  });

  it("uses the generated steps when there are no custom ones", () => {
    expect(milestonesOf({ milestones: null, target_cents: reais(1000) }, reais(250)).slice(0, 4)).toEqual([
      { cents: reais(100), state: "reached" },
      { cents: reais(200), state: "reached" },
      { cents: reais(300), state: "current" },
      { cents: reais(400), state: "locked" },
    ]);
  });

  it("finds the highest step reached", () => {
    expect(reachedMilestone(milestonesOf(plan, reais(1000) - 1))).toBe(0);
    expect(reachedMilestone(milestonesOf(plan, reais(2500)))).toBe(reais(2000));
  });
});

describe("progress", () => {
  it("stays between 0 and 1", () => {
    expect(reserveProgress(-500, 1000)).toBe(0);
    expect(reserveProgress(250, 1000)).toBe(0.25);
    expect(reserveProgress(5000, 1000)).toBe(1);
    expect(reserveProgress(100, 0)).toBe(0);
  });

  it.each([
    [0, "empty"],
    [1, "starting"],
    [249, "starting"],
    [250, "growing"],
    [749, "growing"],
    [750, "almost"],
    [999, "almost"],
    [1000, "done"],
  ])("at %d of 1000 the mood is %s", (current, mood) => {
    expect(reserveMood(current, 1000)).toBe(mood);
  });
});

describe("monthsToTarget", () => {
  it("divides what is missing by the deposit when nothing yields", () => {
    expect(monthsToTarget(0, reais(10000), reais(1000), 0)).toBe(10);
    expect(monthsToTarget(0, reais(10000) + 1, reais(1000), 0)).toBe(11);
    expect(monthsToTarget(reais(4000), reais(10000), reais(1000), 0)).toBe(6);
  });

  it("gets there sooner with yield", () => {
    // 1.000 a month at 1%: 9.368,53 after 9 months and 10.462,21 after 10.
    expect(monthsToTarget(0, reais(9368), reais(1000), ONE_PERCENT_A_MONTH)).toBe(9);
    expect(monthsToTarget(0, reais(9369), reais(1000), ONE_PERCENT_A_MONTH)).toBe(10);
    expect(monthsToTarget(0, reais(9368), reais(1000), 0)).toBe(10);
  });

  it("grows by yield alone, and never without it", () => {
    // Money doubles at 1% a month in ln 2 / ln 1,01 = 69,66 months.
    expect(monthsToTarget(reais(1000), reais(2000), 0, ONE_PERCENT_A_MONTH)).toBe(70);
    expect(monthsToTarget(reais(1000), reais(2000), 0, 0)).toBeNull();
    expect(monthsToTarget(0, reais(2000), 0, ONE_PERCENT_A_MONTH)).toBeNull();
  });

  it("is zero when the target is already there", () => {
    expect(monthsToTarget(reais(1000), reais(1000), 0, 0)).toBe(0);
    expect(monthsToTarget(reais(2000), reais(1000), reais(100), ONE_PERCENT_A_MONTH)).toBe(0);
  });

  it("gives up after the longest plan", () => {
    expect(monthsToTarget(0, MAX_PLAN_MONTHS * 100, 100, 0)).toBe(MAX_PLAN_MONTHS);
    expect(monthsToTarget(0, MAX_PLAN_MONTHS * 100 + 1, 100, 0)).toBeNull();
  });
});

describe("yieldAlone", () => {
  it("keeps growing on its own yield with no deposits", () => {
    expect(yieldAlone(100000, ONE_PERCENT_A_MONTH, 2)).toEqual([0, 1000, 2010]);
  });

  it("stays at zero when the money does not yield", () => {
    expect(yieldAlone(100000, 0, 2)).toEqual([0, 0, 0]);
  });
});

describe("projectReserve", () => {
  it("yields on the balance and then adds the deposit", () => {
    // 1.000,00 → 1.010,00 + 100,00 → 1.121,10 + 100,00
    expect(projectReserve(100000, 10000, ONE_PERCENT_A_MONTH, 2)).toEqual([100000, 111000, 122110]);
  });
});

describe("monthlyNeeded", () => {
  it("rounds the deposit up without yield", () => {
    expect(monthlyNeeded(0, 1000, 3, 0)).toBe(334);
    expect(monthlyNeeded(reais(4000), reais(10000), 6, 0)).toBe(reais(1000));
  });

  it("needs less with yield", () => {
    // 1.000.000 / ((1,01^10 - 1) / 0,01) = 95.582,08 cents.
    expect(monthlyNeeded(0, reais(10000), 10, ONE_PERCENT_A_MONTH)).toBe(95583);
  });

  it("needs nothing when the target is there or the yield alone gets there", () => {
    expect(monthlyNeeded(reais(1000), reais(1000), 5, 0)).toBe(0);
    expect(monthlyNeeded(reais(1000), reais(2000), 70, ONE_PERCENT_A_MONTH)).toBe(0);
    expect(monthlyNeeded(reais(1000), reais(2000), 69, ONE_PERCENT_A_MONTH)).toBeGreaterThan(0);
  });

  it("is the smallest deposit that holds the whole target on the date", () => {
    const target = reais(25000);
    for (const current of [0, 12345, reais(900)]) {
      for (const months of [1, 2, 7, 12, 36, 120]) {
        const needed = monthlyNeeded(current, target, months, ONE_PERCENT_A_MONTH);
        // Tolerance for floating point only, far below a cent.
        expect(balanceAt1Percent(current, needed, months)).toBeGreaterThanOrEqual(target - 1e-4);
        expect(balanceAt1Percent(current, needed - 1, months)).toBeLessThan(target);
      }
    }
  });

  it("agrees with monthsToTarget: one cent less misses the date", () => {
    // 900,60 at 1% = 909,606, so 90,394 is missing: 90,40 gets there and 90,39 stops at 999,996.
    const [current, target] = [90060, 100000];
    const needed = monthlyNeeded(current, target, 1, ONE_PERCENT_A_MONTH);
    expect(needed).toBe(9040);
    expect(monthsToTarget(current, target, needed, ONE_PERCENT_A_MONTH)).toBe(1);
    expect(monthsToTarget(current, target, needed - 1, ONE_PERCENT_A_MONTH)).toBe(2);
  });
});

describe("forecastReserve", () => {
  const plan = { target_cents: reais(12000), yield_kind: "none" as const, cdi_rate: 0, cdi_share: 1, fixed_rate: 0, plan_mode: "monthly" as const, monthly_cents: reais(1000), target_month: null };

  it("finds the month of a monthly plan", () => {
    expect(forecastReserve(plan, 0, "2026-12-14")).toEqual({ monthly_cents: reais(1000), months: 12, month: "2027-12", months_without_yield: 12, yield_cents: 0 });
  });

  it("finds the deposit of a plan by date", () => {
    expect(forecastReserve({ ...plan, plan_mode: "date", monthly_cents: 0, target_month: "2027-06" }, 0, "2026-12-14")).toMatchObject({ monthly_cents: reais(2000), months: 6, month: "2027-06" });
  });

  it.each([
    ["the CDI", { yield_kind: "cdi" as const, cdi_rate: ONE_PERCENT_A_MONTH }],
    ["a fixed rate", { yield_kind: "fixed" as const, fixed_rate: ONE_PERCENT_A_MONTH }],
  ])("shows what the yield of %s adds", (_, terms) => {
    const forecast = forecastReserve({ ...plan, ...terms, target_cents: reais(9368) }, 0, "2026-12-14")!;
    expect(forecast).toMatchObject({ months: 9, month: "2027-09", months_without_yield: 10 });
    // 9.368,53 at the end, 9.000,00 of it deposited.
    expect(forecast.yield_cents).toBe(36853);
  });

  it("has no answer before an amount or a future date is chosen", () => {
    expect(forecastReserve({ ...plan, monthly_cents: 0 }, 0, "2026-12-14")).toBeNull();
    expect(forecastReserve({ ...plan, plan_mode: "date" }, 0, "2026-12-14")).toBeNull();
    expect(forecastReserve({ ...plan, plan_mode: "date", target_month: "2026-12" }, 0, "2026-12-14")).toBeNull();
  });

  it("has no month for a plan that never gets there", () => {
    expect(forecastReserve({ ...plan, monthly_cents: 1 }, 0, "2026-12-14")).toMatchObject({ months: null, month: null, yield_cents: 0 });
  });

  it("counts months across years", () => {
    expect(monthsBetween("2026-12", "2027-01")).toBe(1);
    expect(monthsBetween("2026-12", "2028-11")).toBe(23);
    expect(monthsBetween("2026-12", "2026-10")).toBe(-2);
  });
});

describe("isBusinessDay", () => {
  it.each([
    ["2026-12-12", "Saturday"],
    ["2026-12-13", "Sunday"],
    ["2026-01-01", "New Year"],
    ["2026-02-16", "Carnival Monday"],
    ["2026-02-17", "Carnival Tuesday"],
    ["2026-04-03", "Good Friday"],
    ["2026-06-04", "Corpus Christi"],
    ["2026-12-25", "Christmas"],
    ["2027-02-08", "Carnival Monday of another year"],
  ])("%s is closed (%s)", (date) => {
    expect(isBusinessDay(date)).toBe(false);
  });

  it.each(["2026-12-14", "2026-12-24", "2026-12-28", "2026-02-13", "2026-02-18", "2026-04-02", "2026-04-06", "2026-06-03", "2026-06-05"])("%s is open", (date) => {
    expect(isBusinessDay(date)).toBe(true);
  });
});

describe("annualYield", () => {
  const terms = { yield_kind: "cdi" as YieldKind, cdi_rate: 0.1365, cdi_share: 1, fixed_rate: 0.09 };

  it("applies the CDI share to the daily rate", () => {
    expect(annualYield(terms)).toBeCloseTo(0.1365, 10);
    expect(annualYield({ ...terms, cdi_share: 0 })).toBe(0);
    expect(annualYield({ ...terms, cdi_share: 1.1 })).toBeCloseTo((1 + 0.00050788 * 1.1) ** 252 - 1, 4);
  });

  it("uses 0,5% a month for the savings account", () => {
    expect(annualYield({ ...terms, yield_kind: "savings" })).toBeCloseTo(0.0616778, 7);
    // 10.000,00 + 0,5% = 10.050,00, and 10.100,25 a month later.
    expect(projectReserve(1000000, 0, annualYield({ ...terms, yield_kind: "savings" }), 2)).toEqual([1000000, 1005000, 1010025]);
  });

  it("uses the rate of the user as it is, and zero for money that does not yield", () => {
    expect(annualYield({ ...terms, yield_kind: "fixed" })).toBe(0.09);
    expect(annualYield({ ...terms, yield_kind: "none" })).toBe(0);
  });

  it.each<[YieldKind, number]>([
    ["cdi", 136500],
    ["savings", 61678],
    ["fixed", 90000],
    ["none", 0],
  ])("earns the whole year of %s over 252 business days", (yield_kind, cents) => {
    const earned = accruedYield(reais(10000), [], "2024-12-31", "2025-12-31", annualYield({ ...terms, yield_kind }));
    expect(Math.abs(earned - cents)).toBeLessThanOrEqual(1);
  });
});

describe("accrued yield", () => {
  /** Banco Central, series 12. */
  const DAILY = 1.00050788;

  it("has a default rate that matches the daily one", () => {
    expect(DEFAULT_CDI_RATE).toBeCloseTo(DAILY ** 252 - 1, 4);
  });

  it("earns the annual rate over 252 business days", () => {
    // 2025 has 261 weekdays and 9 bank holidays on weekdays: exactly 252 business days.
    const earned = accruedYield(reais(10000), [], "2024-12-31", "2025-12-31", 0.1365);
    expect(Math.abs(earned - reais(1365))).toBeLessThanOrEqual(1);
  });

  it("earns one day on a business day and nothing on a weekend", () => {
    // 10.000,00 x 0,050788% = 5,08
    expect(accruedYield(reais(10000), [], "2026-12-10", "2026-12-11", 0.1365)).toBe(508);
    expect(accruedYield(reais(10000), [], "2026-12-11", "2026-12-13", 0.1365)).toBe(0);
    expect(accruedYield(reais(10000), [], "2026-12-11", "2026-12-14", 0.1365)).toBe(508);
  });

  it("starts yielding on a deposit in the next business day", () => {
    const friday = [{ date: "2026-12-11", cents: reais(10000) }];
    expect(accruedYield(0, friday, "2026-12-10", "2026-12-11", 0.1365)).toBe(0);
    expect(accruedYield(0, friday, "2026-12-10", "2026-12-13", 0.1365)).toBe(0);
    expect(accruedYield(0, friday, "2026-12-10", "2026-12-14", 0.1365)).toBe(508);
  });

  it("stops yielding on money the day after it leaves", () => {
    const out = [{ date: "2026-12-14", cents: -reais(10000) }];
    expect(accruedYield(reais(10000), out, "2026-12-11", "2026-12-14", 0.1365)).toBe(508);
    // What was earned keeps yielding fractions of a cent.
    expect(accruedYield(reais(10000), out, "2026-12-11", "2026-12-18", 0.1365)).toBeLessThanOrEqual(510);
  });

  it("adds up the changes of the same day", () => {
    const changes = [
      { date: "2026-12-11", cents: reais(15000) },
      { date: "2026-12-11", cents: -reais(5000) },
    ];
    expect(accruedYield(0, changes, "2026-12-10", "2026-12-14", 0.1365)).toBe(508);
  });

  it("earns nothing without a rate, on a negative balance or before the first day", () => {
    expect(accruedYield(reais(10000), [], "2025-01-01", "2026-01-01", 0)).toBe(0);
    expect(accruedYield(-reais(10000), [], "2026-12-10", "2026-12-18", 0.1365)).toBe(0);
    expect(accruedYield(reais(10000), [], "2026-12-14", "2026-12-14", 0.1365)).toBe(0);
    expect(accruedYield(reais(10000), [], "2026-12-14", "2026-12-13", 0.1365)).toBe(0);
  });
});
