import "server-only";
import type { BudgetMonth, BudgetPlan as PlanOfScreens, PartKind } from "@/domain/budget";
import type { YearMonth } from "@/domain/dates";
import type { Transaction } from "@/domain/types";
import { apiFetch } from "../api-client";
import { flag, lower, orNull, query, segment } from "./http";
import type { Schemas, WithApiIds } from "./types";

// Budget over the Spring API. The month's figures (limits, spent, left, "Livre") are worked out by the API.

export type BudgetPlan = WithApiIds<PlanOfScreens>;

/** Where an expense counts: the id of a part, "free" (Livre), or null when it is in no part. */
export type BudgetPlace = string | null;

/** Values of one month that differ from the plan, by part id. */
export type MonthValues = { total_cents: number; amounts: Record<string, number> };

export type BudgetInput = {
  total_cents: number;
  /** In order. `id` null = a new part. */
  parts: { id: string | null; name: string; icon: string; color: string; kind: PartKind; amount_cents: number }[];
};

export type BudgetView = WithApiIds<BudgetMonth> & {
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
type StatusPayload = { limitCents: number; usedCents: number; pendingCents: number; leftCents: number; overCents: number };
type MonthPayload = {
  month: string;
  adjusted: boolean;
  plan: PlanPayload;
  totalCents: number;
  parts: (StatusPayload & Omit<PartPayload, "amountCents">)[];
  free: StatusPayload & { coveredCents: number };
  availableCents: number;
  unplacedCents: number;
};

const toPlan = (plan: PlanPayload): BudgetPlan => ({
  total_cents: plan.totalCents,
  parts: plan.parts.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color, kind: lower<PartKind>(p.kind), amount_cents: p.amountCents })),
});

const toStatus = (s: StatusPayload) => ({ limit_cents: s.limitCents, used_cents: s.usedCents, pending_cents: s.pendingCents, left_cents: s.leftCents, over_cents: s.overCents });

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
    unplaced_cents: m.unplacedCents,
  };
}

/** A transaction as the API answers it (TransactionResponse). */
type TransactionPayload = Schemas["TransactionResponse"];

/**
 * Local copy of the mapping of a transaction row: it stays here because adapters do not import each other.
 * `budget` is "free" or the id of a part; `reserve_kind` and `investment_kind` are not in the answer.
 */
function toTransaction(t: TransactionPayload): WithApiIds<Transaction> {
  return {
    id: t.id,
    type: lower<Transaction["type"]>(t.type),
    description: t.description,
    amount_cents: t.amountCents,
    date: t.date,
    purchase_date: t.purchaseDate,
    paid: flag(t.paid),
    account_id: t.accountId,
    to_account_id: t.toAccountId,
    card_id: t.cardId,
    invoice_month: t.invoiceMonth,
    category_id: t.categoryId,
    notes: t.notes,
    series_id: t.seriesId,
    series_kind: t.seriesKind ? lower<"installment" | "fixed">(t.seriesKind) : null,
    installment_number: t.installmentNumber,
    installment_total: t.installmentTotal,
    tag_ids: t.tagIds.length ? t.tagIds.join(",") : null,
    budget_rule: t.budget === null ? null : t.budget === "free" ? "free" : "part",
    budget_part_id: t.budget === null || t.budget === "free" ? null : t.budget,
    attachment_count: t.attachmentCount,
  };
}

/** Lançamentos behind one place of a month, newest first. A saving part also has what went into the reserve. */
export async function budgetTransactions(month: YearMonth, place: BudgetPlace): Promise<WithApiIds<Transaction>[]> {
  // In no part is "none" for the API.
  const rows = await apiFetch<TransactionPayload[]>(`/transactions/budget-place${query({ month, place: place ?? "none" })}`);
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
