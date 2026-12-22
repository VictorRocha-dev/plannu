import "server-only";
import type { IsoDate, YearMonth } from "@/domain/dates";
import type { MoveKind, ReservePlan as PlanOfScreens, WithdrawReason, YieldKind } from "@/domain/reserve";
import { apiFetch } from "../api-client";
import { flag, lower, orNull, query } from "./http";
import type { Schemas, WithApiIds } from "./types";

// Emergency reserve over the Spring API. The plan's figures (balance, pending yield, ordering of the moves) come worked out.

export type ReservePlan = WithApiIds<PlanOfScreens>;

export type ReserveInput = Omit<ReservePlan, "celebrated_cents" | "yield_since">;

/** Account opened together with the reserve, out of the Saldo Geral. */
export type NewReserveAccount = { name: string; institution: string | null; color: string | null; balance_cents: number };

export type MoveInput = {
  kind: MoveKind;
  /** Positive. */
  amount_cents: number;
  /** Reserve account. */
  account_id: string;
  /** Where it comes from or goes to; null = outside the app's accounts (income or expense). */
  other_account_id: string | null;
  date: IsoDate;
  /** Withdrawals only. */
  reason?: WithdrawReason | null;
  notes?: string | null;
};

export type ReserveMovement = {
  id: string;
  date: IsoDate;
  description: string;
  type: string;
  /** Null = not made on the reserve page. */
  reserve_kind: MoveKind | "yield" | null;
  reason: WithdrawReason | null;
  notes: string | null;
  /** Account on the other side of a transfer. */
  other_account: string | null;
  /** Positive = money into the reserve. */
  cents: number;
  balance_cents: number;
};

export type Reserve = {
  plan: ReservePlan;
  /** Linked accounts plus the extra amount. */
  current_cents: number;
  accounts: { id: string; name: string; institution: string | null; color: string | null; balance_cents: number; include_in_total: number }[];
  /** Estimated yield not posted yet, before taxes. */
  pending_yield_cents: number;
};

export type ReserveMonth = { month: YearMonth; balance_cents: number };

// What the API answers (ReserveResponse, MovementResponse, ReserveMonthResponse in planning/internal/dto).
type ReservePayload = {
  plan: {
    targetCents: number;
    extraCents: number;
    accountIds: string[];
    yieldKind: "CDI" | "SAVINGS" | "FIXED" | "NONE";
    cdiShare: number;
    cdiRate: number;
    fixedRate: number;
    planMode: "MONTHLY" | "DATE";
    monthlyCents: number;
    targetMonth: string | null;
    milestones: number[] | null;
    celebratedCents: number;
    yieldSince: string;
  };
  currentCents: number;
  accounts: { id: string; name: string; institution: string | null; color: string | null; balanceCents: number; includeInTotal: boolean }[];
  pendingYieldCents: number;
};
type MovementPayload = {
  id: string;
  date: string;
  description: string;
  type: string;
  reserveKind: "DEPOSIT" | "WITHDRAWAL" | "YIELD" | null;
  reason: string | null;
  notes: string | null;
  otherAccount: string | null;
  cents: number;
  balanceCents: number;
};

/** Null until the user sets a target. */
export async function readReserve(): Promise<Reserve | null> {
  const r = await orNull(() => apiFetch<ReservePayload>("/reserve"));
  if (!r) return null;
  const { plan } = r;
  return {
    plan: {
      target_cents: plan.targetCents,
      extra_cents: plan.extraCents,
      account_ids: plan.accountIds,
      yield_kind: lower<YieldKind>(plan.yieldKind),
      cdi_share: plan.cdiShare,
      cdi_rate: plan.cdiRate,
      fixed_rate: plan.fixedRate,
      plan_mode: lower<"monthly" | "date">(plan.planMode),
      monthly_cents: plan.monthlyCents,
      target_month: plan.targetMonth,
      milestones: plan.milestones,
      celebrated_cents: plan.celebratedCents,
      yield_since: plan.yieldSince,
    },
    current_cents: r.currentCents,
    accounts: r.accounts.map((a) => ({ id: a.id, name: a.name, institution: a.institution, color: a.color, balance_cents: a.balanceCents, include_in_total: flag(a.includeInTotal) })),
    pending_yield_cents: r.pendingYieldCents,
  };
}

/** Money in and out of the linked accounts, newest first, with the balance after each one. */
export async function reserveMovements(limit = 60): Promise<ReserveMovement[]> {
  const rows = await apiFetch<MovementPayload[]>(`/reserve/movements${query({ limit })}`);
  return rows.map((m) => ({
    id: m.id,
    date: m.date,
    description: m.description,
    type: lower(m.type),
    reserve_kind: m.reserveKind ? lower<MoveKind | "yield">(m.reserveKind) : null,
    reason: m.reason ? lower<WithdrawReason>(m.reason) : null,
    notes: m.notes,
    other_account: m.otherAccount,
    cents: m.cents,
    balance_cents: m.balanceCents,
  }));
}

/** What was saved at the end of each of the last months, oldest first; the current month goes until today. Empty without a reserve. */
export async function reserveHistory(months = 12): Promise<ReserveMonth[]> {
  const rows = await apiFetch<{ month: string; balanceCents: number }[]>(`/reserve/history${query({ months })}`);
  return rows.map((r) => ({ month: r.month, balance_cents: r.balanceCents }));
}

function reserveBody(input: ReserveInput) {
  return {
    targetCents: input.target_cents,
    extraCents: input.extra_cents,
    accountIds: input.account_ids,
    yieldKind: input.yield_kind.toUpperCase() as Schemas["ReserveRequest"]["yieldKind"],
    cdiShare: input.cdi_share,
    cdiRate: input.cdi_rate,
    fixedRate: input.fixed_rate,
    planMode: input.plan_mode.toUpperCase() as Schemas["ReserveRequest"]["planMode"],
    monthlyCents: input.monthly_cents,
    targetMonth: input.target_month,
    milestones: input.milestones,
  } satisfies Partial<Schemas["ReserveRequest"]>;
}

/** Creates the reserve or changes its plan. */
export async function saveReserve(input: ReserveInput): Promise<void> {
  await apiFetch("/reserve", { method: "PUT", json: reserveBody(input) });
}

/** Saves the reserve with an account of its own, created here. The other linked accounts stay. Returns the id of the account. */
export async function saveReserveWithAccount(input: ReserveInput, account: NewReserveAccount): Promise<string> {
  const body = {
    reserve: reserveBody(input),
    account: { name: account.name, institution: account.institution ?? undefined, color: account.color ?? undefined, balanceCents: account.balance_cents },
  } satisfies { reserve: Partial<Schemas["ReserveRequest"]>; account: Partial<Schemas["NewReserveAccountRequest"]> };
  return (await apiFetch<{ accountId: string }>("/reserve/with-account", { method: "POST", json: body })).accountId;
}

/** Puts money in the reserve or takes it out. Returns the id of the transaction created. */
export async function moveReserve(input: MoveInput): Promise<string> {
  const deposit = input.kind === "deposit";
  const body = {
    kind: deposit ? ("DEPOSIT" as const) : ("WITHDRAWAL" as const),
    amountCents: input.amount_cents,
    accountId: input.account_id,
    otherAccountId: input.other_account_id,
    date: input.date,
    // Only a withdrawal has a reason.
    reason: deposit || !input.reason ? null : (input.reason.toUpperCase() as Schemas["MoveRequest"]["reason"]),
    notes: input.notes?.trim() || undefined,
  } satisfies Partial<Schemas["MoveRequest"]>;
  return (await apiFetch<{ transactionId: string }>("/reserve/moves", { method: "POST", json: body })).transactionId;
}

/** Keeps a milestone from being celebrated twice. */
export async function markCelebrated(cents: number): Promise<void> {
  await apiFetch("/reserve/celebrations", { method: "POST", json: { cents } satisfies Partial<Schemas["CelebrationRequest"]> });
}

/** Adds the yield to a linked account, as a balance adjustment. */
export async function postReserveYield(args: { account_id: string; amount_cents: number }): Promise<void> {
  await apiFetch("/reserve/yield", { method: "POST", json: { accountId: args.account_id, amountCents: args.amount_cents } satisfies Partial<Schemas["YieldRequest"]> });
}

/** The transactions stay as they were. */
export async function deleteReserve(): Promise<void> {
  await apiFetch("/reserve", { method: "DELETE" });
}
