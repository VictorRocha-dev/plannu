import { addDays, addMonths, monthOf, type IsoDate, type YearMonth } from "./dates";

// Emergency reserve: milestones, CDI yield and the monthly plan. Pure functions; money in cents, rates as fractions (0.1365 = 13,65%).

/** CDI a year: 0,050788% a day (Banco Central, series 12, 11/12/2026) over 252 business days. The user can change it. */
export const DEFAULT_CDI_RATE = 0.1365;
const BUSINESS_DAYS_A_YEAR = 252;
/** A goal farther than this counts as out of reach. */
export const MAX_PLAN_MONTHS = 600;
export const MAX_MILESTONES = 30;

export type YieldKind = "cdi" | "savings" | "fixed" | "none";
/** Poupança: 0,5% a month. The TR on top of it changes every day and is left out. */
const SAVINGS_RATE = 1.005 ** 12 - 1;

export type ReservePlan = {
  target_cents: number;
  /** Money kept outside the linked accounts. */
  extra_cents: number;
  account_ids: string[];
  yield_kind: YieldKind;
  /** Share of the CDI (1 = 100%), for `cdi`. */
  cdi_share: number;
  /** CDI a year, for `cdi`. */
  cdi_rate: number;
  /** Rate a year, for `fixed`. */
  fixed_rate: number;
  plan_mode: "monthly" | "date";
  monthly_cents: number;
  target_month: YearMonth | null;
  /** Custom steps; null = generated from the target. */
  milestones: number[] | null;
  /** Highest milestone already celebrated. */
  celebrated_cents: number;
  /** Yield is counted from the day after this one. */
  yield_since: IsoDate;
};

export type Milestone = { cents: number; state: "reached" | "current" | "locked" };

/** First steps, close together: the early wins are what gets people going. */
const FIRST_STEPS = [500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000, 50000, 75000, 100000, 150000, 200000, 300000, 500000].map((reais) => reais * 100);

/** Largest round number (1, 2, 2.5 or 5 times a power of ten) that is not above `value`. */
function roundStep(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  return Math.round((value >= 5 * power ? 5 : value >= 2.5 * power ? 2.5 : value >= 2 * power ? 2 : 1) * power);
}

/** Small steps up to the target: close together at first, then one about every tenth of it. */
export function defaultMilestones(target: number): number[] {
  if (target <= 0) return [];
  if (target < 10000) return [target];
  let steps = stepsUpTo(target, roundStep(target / 10));
  for (let wider = 2; steps.length > MAX_MILESTONES; wider *= 2) steps = stepsUpTo(target, roundStep(target / 10) * wider);
  return steps;
}

function stepsUpTo(target: number, step: number) {
  const steps: number[] = [];
  for (const value of FIRST_STEPS) {
    if (value - (steps.at(-1) ?? 0) >= step) break;
    steps.push(value);
  }
  const start = (Math.floor((steps.at(-1) ?? 0) / step) + 1) * step;
  // A step right below the target would be reached together with it.
  for (let value = start; value <= target - step / 2; value += step) steps.push(value);
  return [...steps, target];
}

/** Sorted, unique, inside the target, with the target as the last one. */
export function normalizeMilestones(values: number[], target: number): number[] {
  const inside = [...new Set(values.map(Math.round))].filter((v) => v > 0 && v < target).sort((a, b) => a - b);
  return [...inside, target];
}

export function milestonesOf(plan: Pick<ReservePlan, "milestones" | "target_cents">, current: number): Milestone[] {
  const steps = plan.milestones ? normalizeMilestones(plan.milestones, plan.target_cents) : defaultMilestones(plan.target_cents);
  const next = steps.find((v) => v > current);
  return steps.map((cents) => ({ cents, state: cents <= current ? "reached" : cents === next ? "current" : "locked" }));
}

/** Highest milestone reached, 0 when none. */
export const reachedMilestone = (milestones: Milestone[]) => milestones.reduce((top, m) => (m.state === "reached" ? Math.max(top, m.cents) : top), 0);

/** Share of the target, from 0 to 1. */
export const reserveProgress = (current: number, target: number) => (target > 0 ? Math.min(1, Math.max(0, current / target)) : 0);

export type ReserveMood = "empty" | "starting" | "growing" | "almost" | "done";
export function reserveMood(current: number, target: number): ReserveMood {
  const share = reserveProgress(current, target);
  return share >= 1 ? "done" : share >= 0.75 ? "almost" : share >= 0.25 ? "growing" : current > 0 ? "starting" : "empty";
}

type YieldTerms = Pick<ReservePlan, "yield_kind" | "cdi_share" | "cdi_rate" | "fixed_rate">;

const perDay = (annual: number) => (1 + annual) ** (1 / BUSINESS_DAYS_A_YEAR) - 1;

/** What the money yields a year, before taxes. The share of the CDI applies to each day. */
export function annualYield(terms: YieldTerms): number {
  switch (terms.yield_kind) {
    case "cdi":
      return (1 + perDay(terms.cdi_rate) * terms.cdi_share) ** BUSINESS_DAYS_A_YEAR - 1;
    case "savings":
      return SAVINGS_RATE;
    case "fixed":
      return terms.fixed_rate;
    case "none":
      return 0;
  }
}
const monthlyRate = (annual: number) => (1 + annual) ** (1 / 12) - 1;

/** What `current` earns by itself, accumulated month by month, with nothing else put in. Index 0 is today. */
export const yieldAlone = (current: number, annual: number, months: number): number[] => projectReserve(current, 0, annual, months).map((cents) => cents - current);

/** Balance after each month (index 0 = today): the balance yields, then the deposit comes in. */
export function projectReserve(current: number, monthly: number, annual: number, months: number): number[] {
  const rate = monthlyRate(annual);
  const out = [current];
  let balance = current;
  for (let i = 0; i < months; i++) out.push(Math.round((balance = balance * (1 + rate) + monthly)));
  return out;
}

/** Months until the target; 0 when it is already there, null when it is never reached. */
export function monthsToTarget(current: number, target: number, monthly: number, annual: number): number | null {
  if (current >= target) return 0;
  const rate = monthlyRate(annual);
  let balance = current;
  for (let i = 1; i <= MAX_PLAN_MONTHS; i++) {
    balance = balance * (1 + rate) + monthly;
    // The margin only absorbs floating point noise.
    if (balance >= target - 1e-4) return i;
  }
  return null;
}

/** Smallest monthly deposit, in whole cents, that reaches the target in `months`. */
export function monthlyNeeded(current: number, target: number, months: number, annual: number): number {
  if (current >= target || months <= 0) return Math.max(0, target - current);
  const rate = monthlyRate(annual);
  const growth = (1 + rate) ** months;
  const missing = target - current * growth;
  if (missing <= 0) return 0;
  return Math.ceil(rate === 0 ? missing / months : (missing * rate) / (growth - 1));
}

export const monthsBetween = (from: YearMonth, to: YearMonth) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

export type Forecast = {
  monthly_cents: number;
  months: number | null;
  /** Month the target is reached. */
  month: YearMonth | null;
  /** Same deposits with no yield. */
  months_without_yield: number | null;
  /** Yield earned until the target. */
  yield_cents: number;
};

/** What the plan leads to. Null while no monthly amount or date was chosen. */
export function forecastReserve(plan: YieldTerms & Pick<ReservePlan, "target_cents" | "plan_mode" | "monthly_cents" | "target_month">, current: number, today: IsoDate): Forecast | null {
  const annual = annualYield(plan);
  const now = monthOf(today);
  let monthly = plan.monthly_cents;
  if (plan.plan_mode === "date") {
    if (!plan.target_month || plan.target_month <= now) return null;
    monthly = monthlyNeeded(current, plan.target_cents, monthsBetween(now, plan.target_month), annual);
  } else if (monthly <= 0) return null;
  const months = monthsToTarget(current, plan.target_cents, monthly, annual);
  const total = months === null ? 0 : projectReserve(current, monthly, annual, months)[months];
  return {
    monthly_cents: monthly,
    months,
    month: months === null ? null : addMonths(now, months),
    months_without_yield: monthsToTarget(current, plan.target_cents, monthly, 0),
    yield_cents: months === null ? 0 : Math.max(0, total - current - monthly * months),
  };
}

/** Easter Sunday (Meeus). */
function easter(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return `${year}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

const FIXED_HOLIDAYS = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25"]);
/** Dia da Consciência Negra, a national holiday from 2024 on (Lei 14.759/2023). */
const BLACK_CONSCIOUSNESS = { day: "11-20", since: 2024 };

/** Day with CDI: weekdays that are not national bank holidays. */
export function isBusinessDay(date: IsoDate): boolean {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6 || FIXED_HOLIDAYS.has(date.slice(5))) return false;
  if (date.slice(5) === BLACK_CONSCIOUSNESS.day && Number(date.slice(0, 4)) >= BLACK_CONSCIOUSNESS.since) return false;
  const sunday = easter(Number(date.slice(0, 4)));
  // Carnival (Monday and Tuesday), Good Friday and Corpus Christi.
  return ![-48, -47, -2, 60].some((offset) => addDays(sunday, offset) === date);
}

/**
 * Estimated yield, before taxes, from the day after `since` up to `until` (both dates closed). `opening` is the balance at
 * the end of `since`; each business day yields on the balance the day started with.
 */
export function accruedYield(opening: number, changes: { date: IsoDate; cents: number }[], since: IsoDate, until: IsoDate, annual: number): number {
  const rate = perDay(annual);
  if (rate <= 0) return 0;
  const byDay = new Map<IsoDate, number>();
  for (const c of changes) byDay.set(c.date, (byDay.get(c.date) ?? 0) + c.cents);
  let balance = opening;
  let earned = 0;
  for (let day = addDays(since, 1); day <= until; day = addDays(day, 1)) {
    if (isBusinessDay(day)) earned += Math.max(0, balance + earned) * rate;
    balance += byDay.get(day) ?? 0;
  }
  return Math.round(earned);
}

export type MoveKind = "deposit" | "withdrawal";
export const WITHDRAW_REASONS = ["health", "car", "home", "job", "family", "other"] as const;
export type WithdrawReason = (typeof WITHDRAW_REASONS)[number];
