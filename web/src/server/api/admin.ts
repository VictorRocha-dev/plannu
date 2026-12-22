import "server-only";
import { notFound } from "next/navigation";
import type { CancelReason } from "@/features/billing/cancel";
import type { PlanId } from "@/features/billing/pricing";
import { ApiError, apiFetch } from "../api-client";
import type { SubscriptionStatus } from "./billing";
import { lower, query, segment } from "./http";
import { withApi } from "./page";
import type { Operations, Schemas } from "./types";

// The owner's read-only panel from the Spring API (/admin/**, role plannu-admin). Counts, bytes and dates only: the API
// never sends a balance, a description or a file name, and nothing here asks for one.

/** The sort keys of GET /admin/users. */
export type AdminSort = NonNullable<NonNullable<Operations["listAdminUser"]["parameters"]["query"]>["sort"]>;
export type AdminOrder = "asc" | "desc";

export interface SubscriptionSummary {
  /** Accounts in each status; zero for the empty ones. */
  byStatus: Record<SubscriptionStatus, number>;
  /** What the active accounts pay per month, in cents. */
  expectedMonthlyCents: number;
  /** Paid periods that end in the next 7 days (people who may leave, or who have to pay again). */
  periodsEndingInSevenDays: number;
  /** New accounts per Brasília day, the last 30 days ending today, oldest first. */
  newAccounts: { day: string; accounts: number }[];
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  lastSeenAt: string | null;
  plan: PlanId | null;
  status: SubscriptionStatus | null;
  /** When the paid period ends. */
  endsAt: string | null;
  transactions: number;
  attachmentBytes: number;
}

export interface AdminUserPage {
  items: AdminUser[];
  total: number;
  /** Starts at 0, as in the API. */
  page: number;
  size: number;
}

export type ServerStatus = Schemas["ServerResponse"];

const STATUSES: SubscriptionStatus[] = ["none", "active", "past_due", "canceled", "expired", "comp"];

export async function readSubscriptionSummary(): Promise<SubscriptionSummary> {
  const p = await apiFetch<Schemas["SubscriptionSummaryResponse"]>("/admin/subscriptions/summary");
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<SubscriptionStatus, number>;
  for (const { status, accounts } of p.byStatus) byStatus[lower<SubscriptionStatus>(status)] = accounts;
  return { byStatus, expectedMonthlyCents: p.expectedMonthlyRevenueCents, periodsEndingInSevenDays: p.periodsEndingInSevenDays, newAccounts: p.newAccounts };
}

/** What someone said when canceling. The API never says who. */
export interface CancellationNote {
  day: string;
  plan: PlanId | null;
  reason: CancelReason | null;
  comment: string | null;
}

/** GET /admin/subscriptions/cancellations: the 50 newest. */
export async function listCancellations(): Promise<CancellationNote[]> {
  const notes = await apiFetch<Schemas["CancellationFeedbackResponse"][]>("/admin/subscriptions/cancellations");
  return notes.map((n) => ({ day: n.day, plan: n.plan ? lower<PlanId>(n.plan) : null, reason: n.reason ? lower<CancelReason>(n.reason) : null, comment: n.comment ?? null }));
}

export async function listAdminUsers(params: { search: string; sort: AdminSort; order: AdminOrder; page: number; size: number }): Promise<AdminUserPage> {
  const p = await apiFetch<Schemas["AdminUserPage"]>(
    `/admin/users${query({ search: params.search.trim() || undefined, sort: params.sort, order: params.order.toUpperCase(), page: params.page, size: params.size })}`,
  );
  return {
    ...p,
    items: p.items.map((u) => ({ ...u, plan: u.plan ? lower<PlanId>(u.plan) : null, status: u.status ? lower<SubscriptionStatus>(u.status) : null })),
  };
}

export const readServerStatus = () => apiFetch<ServerStatus>("/admin/server");

/**
 * The frame of an /admin page: the API decides who may come in. Its 403 (no plannu-admin role in the token) is the not-found
 * page, so the panel does not even confirm that it exists; the rest is what withApi already does.
 */
export function adminPage<Args extends unknown[], Result>(page: (...args: Args) => Promise<Result>): (...args: Args) => Promise<Result> {
  return withApi(async (...args: Args) => {
    try {
      return await page(...args);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) notFound();
      throw error;
    }
  });
}

/** A free access the owner released to an e-mail (payments contract). `inUse`: the person already signed in with that address. */
export interface Grant {
  id: string;
  email: string;
  note: string | null;
  endsOn: string | null;
  createdAt: string;
  createdBy: string;
  inUse: boolean;
  /** The address already pays: the screen warns the owner. */
  payingToo: boolean;
}

export const listGrants = () => apiFetch<Grant[]>("/admin/grants");

export const createGrant = (input: { email: string; note?: string; endsOn?: string }) => apiFetch<Grant>("/admin/grants", { method: "POST", json: input });

export const revokeGrant = (id: string) => apiFetch(`/admin/grants/${segment(id)}`, { method: "DELETE" });
