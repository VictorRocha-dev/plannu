import "server-only";
import type { BudgetMonth, BudgetPlace, BudgetPlan, MonthValues, PartKind } from "@/domain/budget";
import type { YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { apiFetch } from "../api-client";
import { lower, orNull, query, segment } from "./http";
import { toTransaction } from "./transactions";
import type { Schemas } from "./types";

// Budget over the Spring API. The month's figures (limits, spent, left, "Livre") are worked out by the API.

export type BudgetInput = {
  total_cents: number;
  /** In order. `id` null = a new part. */
  parts: { id: string | null; name: string; icon: string; color: string; kind: PartKind; amount_cents: number }[];
};

export type BudgetView = BudgetMonth & {
  month: YearMonth;
  plan: BudgetPlan;
  /** This month has values of its own. */
  adjusted: boolean;
};

/** `cents`: average income of a month, in whole R$ 100. */
export type UsualIncome = { cents: number; months: number };

// What the API answers (BudgetPlanResponse, BudgetMonthResponse, UsualIncomeResponse in planning/internal/dto; the generated types do not describe them yet).
type PartPayload = { id: string; name: string; icon: string; color: string; kind: "SPENDING" | "SAVING"; amountCents: number };
type PlanPayload = { totalCents: number; parts: PartPayload[] };
type StatusPayload = { limitCents: number; usedCents: number; pendingCents: number; leftCents: number; leftAfterPendingCents: number; overCents: number };
type MonthPayload = {
  month: string;
  adjusted: boolean;
  plan: PlanPayload;
  totalCents: number;
  parts: (StatusPayload & Omit<PartPayload, "amountCents">)[];
  free: StatusPayload & { coveredCents: number };
  availableCents: number;
  availableAfterPendingCents: number;
  unplacedCents: number;
};

const toPlan = (plan: PlanPayload): BudgetPlan => ({
  total_cents: plan.totalCents,
  parts: plan.parts.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color, kind: lower<PartKind>(p.kind), amount_cents: p.amountCents })),
});

const toStatus = (s: StatusPayload) => ({ limit_cents: s.limitCents, used_cents: s.usedCents, pending_cents: s.pendingCents, left_cents: s.leftCents, after_pending_cents: s.leftAfterPendingCents, over_cents: s.overCents });

/** Null until the user creates it. */
export async function readBudget(): Promise<BudgetPlan | null> {
  const plan = await orNull(() => apiFetch<PlanPayload>("/budget"));
  return plan && toPlan(plan);
}

/** The month's figures, null without a budget. */
export async function readBudgetMonth(month: YearMonth): Promise<BudgetView | null> {
  const m = await orNull(() => apiFetch<MonthPayload>(`/budget/months/${segment(month)}`));
  if (!m) return null;
  return {
    month,
    plan: toPlan(m.plan),
    adjusted: m.adjusted,
    total_cents: m.totalCents,
    parts: m.parts.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color, kind: lower<PartKind>(p.kind), ...toStatus(p) })),
    free: { ...toStatus(m.free), covered_cents: m.free.coveredCents },
    available_cents: m.availableCents,
    available_after_pending_cents: m.availableAfterPendingCents,
    unplaced_cents: m.unplacedCents,
  };
}

/** Lançamentos behind one place of a month, newest first. A saving part also has what went into the reserve. */
export async function budgetTransactions(month: YearMonth, place: BudgetPlace): Promise<Transaction[]> {
  // In no part is "none" for the API.
  const rows = await apiFetch<Schemas["TransactionResponse"][]>(`/transactions/budget-place${query({ month, place: place ?? "none" })}`);
  return rows.map(toTransaction);
}

/** Place of the newest lançamento of each category, to start the next one from it. Empty without a budget. */
export async function lastPlaces(): Promise<Record<string, BudgetPlace>> {
  return (await apiFetch<Record<string, string>>("/budget/last-places")) ?? {};
}

/** A help for who already has history, from the last full months with income. Null for who is starting. */
export async function usualIncome(): Promise<UsualIncome | null> {
  // 204 when there is no history to average.
  return (await apiFetch<UsualIncome | undefined>("/budget/usual-income")) ?? null;
}

/** Creates the budget or replaces its plan. */
export async function saveBudget(input: BudgetInput): Promise<void> {
  const body = {
    totalCents: input.total_cents,
    parts: input.parts.map((p) => ({
      ...(p.id === null ? {} : { id: p.id }),
      name: p.name.trim(),
      icon: p.icon,
      color: p.color,
      kind: p.kind === "saving" ? ("SAVING" as const) : ("SPENDING" as const),
      amountCents: p.amount_cents,
    })),
  } satisfies Partial<Schemas["BudgetRequest"]>;
  await apiFetch("/budget", { method: "PUT", json: body });
}

/** Values for one month only; null goes back to the plan. */
export async function saveBudgetMonth(month: YearMonth, values: MonthValues | null): Promise<void> {
  const path = `/budget/months/${segment(month)}`;
  if (!values) {
    await apiFetch(path, { method: "DELETE" });
    return;
  }
  const body = { totalCents: values.total_cents, amounts: values.amounts } satisfies Partial<Schemas["BudgetMonthRequest"]>;
  await apiFetch(path, { method: "PUT", json: body });
}

/** The lançamentos stay; only the plan and the choices made for it go. */
export async function deleteBudget(): Promise<void> {
  await apiFetch("/budget", { method: "DELETE" });
}
