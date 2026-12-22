// Plans and prices of Plannu in one place (owner's decision of 15/12/2026). Shared by the pricing page and the subscription
// page; the API charges. Money in cents, as everywhere in the app. There is no free trial: the demo takes its place.

export const PRODUCT_NAME = "Plannu";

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
  // R$ 19,90 a month: "ajuda de custo" for the hosted server (owner's decision of 21/12/2026).
  monthly: { id: "monthly", label: "Mensal", months: 1, chargeCents: 1990, monthlyCents: 1990 },
  // R$ 199,00 a year, 17% less than twelve months (22/12/2026, to be confirmed by the owner).
  yearly: { id: "yearly", label: "Anual", months: 12, chargeCents: 19900, monthlyCents: 1658 },
};

export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export const isPlanId = (value: unknown): value is PlanId => value === "monthly" || value === "yearly";

/** The plan of a charge, from its amount in cents (webhooks that arrive before the plan was stored). */
export const planOfCharge = (cents: number): PlanId | null => PLAN_IDS.find((id) => PLANS[id].chargeCents === cents) ?? null;
