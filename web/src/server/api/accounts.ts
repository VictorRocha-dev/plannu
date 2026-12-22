import "server-only";
import type { IsoDate } from "@/domain/dates";
import type { Account, Card } from "@/domain/types";
import { apiFetch, ApiError } from "../api-client";
import { flag, query, segment } from "./http";
import type { Schemas, WithApiIds } from "./types";

// Accounts and cards from the Spring API, in the shape the screens already use (snake_case, lowercase enums, 0/1 flags).

/**
 * What GET /accounts answers (AccountResponse in accounts/internal/dto). The generated `Schemas["AccountResponse"]` is
 * another record with the same name (the reserve's), so it cannot be used here.
 */
export type AccountPayload = {
  id: string;
  name: string;
  institution: string | null;
  kind: "CHECKING" | "SAVINGS" | "INVESTMENT" | "CASH" | "OTHER";
  color: string | null;
  archived: boolean;
  includeInTotal: boolean;
  position: number;
  balanceCents: number;
  forecastCents: number;
};

type CardPayload = Schemas["CardResponse"];

export function toAccount(a: AccountPayload): WithApiIds<Account> {
  return {
    id: a.id,
    name: a.name,
    institution: a.institution,
    kind: a.kind.toLowerCase(),
    color: a.color,
    archived: flag(a.archived),
    // The API has no "hide balance" setting.
    hide_balance: 0,
    include_in_total: flag(a.includeInTotal),
    position: a.position,
    balance_cents: a.balanceCents,
    forecast_cents: a.forecastCents,
  };
}

export function toCard(c: CardPayload): WithApiIds<Card> {
  return {
    id: c.id,
    name: c.name,
    institution: c.institution,
    color: c.color,
    limit_cents: c.limitCents,
    closing_day: c.closingDay,
    due_day: c.dueDay,
    payment_account_id: c.paymentAccountId,
    archived: flag(c.archived),
    position: c.position,
  };
}

const notFoundAsUndefined = (error: unknown) => {
  if (error instanceof ApiError && error.status === 404) return undefined;
  throw error;
};

export async function listAccounts(options: { includeArchived?: boolean; until?: IsoDate } = {}): Promise<WithApiIds<Account>[]> {
  const rows = await apiFetch<AccountPayload[]>(`/accounts${query({ includeArchived: options.includeArchived ? true : undefined, until: options.until })}`);
  return rows.map(toAccount);
}

/** One account with its balance, archived or not. */
export async function getAccount(id: string): Promise<WithApiIds<Account> | undefined> {
  const row = await apiFetch<AccountPayload>(`/accounts/${segment(id)}`).catch(notFoundAsUndefined);
  return row && toAccount(row);
}

export async function listCards(options: { includeArchived?: boolean } = {}): Promise<WithApiIds<Card>[]> {
  const rows = await apiFetch<CardPayload[]>(`/cards${query({ includeArchived: options.includeArchived ? true : undefined })}`);
  return rows.map(toCard);
}

export async function getCard(id: string): Promise<WithApiIds<Card> | undefined> {
  const row = await apiFetch<CardPayload>(`/cards/${segment(id)}`).catch(notFoundAsUndefined);
  return row && toCard(row);
}

export type AccountInput = { name: string; institution?: string | null; kind?: string; color?: string | null; include_in_total?: boolean; initial_balance_cents?: number };

/** Creates the account, or replaces its data when `id` is given. Returns the id. */
export async function saveAccount(input: AccountInput, id?: string): Promise<string> {
  const body = {
    name: input.name.trim(),
    institution: input.institution ?? undefined,
    kind: (input.kind ?? "checking").toUpperCase() as Schemas["AccountRequest"]["kind"],
    color: input.color ?? undefined,
    includeInTotal: input.include_in_total !== false,
    // Only on create: the API ignores it on update.
    ...(id === undefined && input.initial_balance_cents ? { initialBalanceCents: input.initial_balance_cents } : {}),
  } satisfies Partial<Schemas["AccountRequest"]>;
  const saved = await apiFetch<AccountPayload>(id === undefined ? "/accounts" : `/accounts/${segment(id)}`, { method: id === undefined ? "POST" : "PUT", json: body });
  return saved.id;
}

/** "Não somar no Saldo Geral": counts (or not) the account in the overview's total. */
export async function setAccountInTotal(id: string, inTotal: boolean): Promise<void> {
  await apiFetch(`/accounts/${segment(id)}`, { method: "PATCH", json: { inTotal } satisfies Partial<Schemas["AccountPatchRequest"]> });
}

export async function archiveAccount(id: string, archived: boolean): Promise<void> {
  await apiFetch(`/accounts/${segment(id)}`, { method: "PATCH", json: { archived } satisfies Partial<Schemas["AccountPatchRequest"]> });
}

export async function deleteAccount(id: string): Promise<void> {
  await apiFetch(`/accounts/${segment(id)}`, { method: "DELETE" });
}

export type CardInput = { name: string; institution?: string | null; color?: string | null; limit_cents: number; closing_day: number; due_day: number; payment_account_id?: string | null };

/** Creates the card, or replaces its data when `id` is given. Returns the id. */
export async function saveCard(input: CardInput, id?: string): Promise<string> {
  const body = {
    name: input.name.trim(),
    institution: input.institution ?? undefined,
    color: input.color ?? undefined,
    limitCents: input.limit_cents,
    closingDay: input.closing_day,
    dueDay: input.due_day,
    paymentAccountId: input.payment_account_id ?? null,
  } satisfies Partial<Schemas["CardRequest"]>;
  const saved = await apiFetch<CardPayload>(id === undefined ? "/cards" : `/cards/${segment(id)}`, { method: id === undefined ? "POST" : "PUT", json: body });
  return saved.id;
}

export async function archiveCard(id: string, archived: boolean): Promise<void> {
  await apiFetch(`/cards/${segment(id)}`, { method: "PATCH", json: { archived } satisfies Partial<Schemas["ArchiveRequest"]> });
}
