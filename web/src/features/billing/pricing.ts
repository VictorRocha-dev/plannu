// Plans and prices of Plannu in one place (owner's decision of 15/12/2026). Shared by the pricing page, the subscription
// page and the server (Asaas charges, webhook). Money in cents, as everywhere in the app.

export const PRODUCT_NAME = "Plannu";

/** Free trial from sign-up, no card needed. */
export const TRIAL_DAYS = 7;

/** After a charge goes overdue, the app stays fully usable for this many days. */
export const PAST_DUE_GRACE_DAYS = 3;

/** Trials that ended this many days ago without any payment are listed for deletion. */
export const ABANDONED_TRIAL_DAYS = 30;

export type PlanId = "monthly" | "yearly";

export interface Plan {
  id: PlanId;
  label: string;
  /** Months one payment covers. */
  months: number;
  /** What each charge costs. */
  chargeCents: number;
  /** The price per month shown to the customer. */
  monthlyCents: number;
}

export const PLANS: Record<PlanId, Plan> = {
  monthly: { id: "monthly", label: "Mensal", months: 1, chargeCents: 2600, monthlyCents: 2600 },
  yearly: { id: "yearly", label: "Anual", months: 12, chargeCents: 23880, monthlyCents: 1990 },
};

export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export const isPlanId = (value: unknown): value is PlanId => value === "monthly" || value === "yearly";

/** What a year of the monthly plan costs. */
export const monthlyYearCents = () => PLANS.monthly.chargeCents * 12;

/** Money saved in a year by paying yearly: 312,00 - 238,80 = 73,20. */
export const yearlySavingsCents = () => monthlyYearCents() - PLANS.yearly.chargeCents;

/** Share saved by paying yearly, rounded to a whole percent (23). */
export const yearlySavingsPercent = () => Math.round((yearlySavingsCents() / monthlyYearCents()) * 100);

/** The plan of a charge, from its amount in cents (webhooks that arrive before the plan was stored). */
export const planOfCharge = (cents: number): PlanId | null => PLAN_IDS.find((id) => PLANS[id].chargeCents === cents) ?? null;
