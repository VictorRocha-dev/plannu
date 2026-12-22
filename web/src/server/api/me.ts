import "server-only";
import { apiFetch } from "../api-client";

// The signed-in person as the Spring API knows them (GET /me and its siblings): name, terms and the state of the account.
// The contract in contracts/openapi.yaml does not describe these routes yet; the shapes follow docs/account-deletion.md and
// the MeResponse of the identity module.

export type AccountState = "active" | "deletion_scheduled" | "deleting";

export type Me = {
  userId: string;
  email: string;
  name: string | null;
  /** Nothing is asked: the version in force is the one the person accepted. */
  termsAccepted: boolean;
  /** Accepted some version before (so a new one is a "what changed", not a first sign-up). */
  acceptedBefore: boolean;
  /** The version in force: what POST /me/terms takes. */
  termsVersion: string;
  state: AccountState;
  /** ISO instant the data is deleted; null unless a deletion is scheduled. */
  deletionScheduledFor: string | null;
};

type MePayload = {
  userId: string;
  email: string;
  name?: string | null;
  account: { state: "ACTIVE" | "DELETION_SCHEDULED" | "DELETING"; deletionScheduledFor?: string | null };
  terms: { acceptedVersion?: string | null; currentVersion: string; acceptanceRequired: boolean };
};

export const toMe = (p: MePayload): Me => ({
  userId: p.userId,
  email: p.email,
  name: p.name?.trim() || null,
  termsAccepted: !p.terms.acceptanceRequired,
  acceptedBefore: Boolean(p.terms.acceptedVersion),
  termsVersion: p.terms.currentVersion,
  state: p.account.state.toLowerCase() as AccountState,
  deletionScheduledFor: p.account.deletionScheduledFor ?? null,
});

/** A fresh read, never the copy kept for the rest of the request: callers use it right after a change. */
export async function readMe(): Promise<Me> {
  return toMe(await apiFetch<MePayload>("/me", { headers: {} }));
}

export async function saveName(name: string): Promise<Me> {
  return toMe(await apiFetch<MePayload>("/me", { method: "PATCH", json: { name } }));
}

export async function acceptTerms(version: string): Promise<Me> {
  return toMe(await apiFetch<MePayload>("/me/terms", { method: "POST", json: { version } }));
}

/** Schedules the deletion for 7 days from now (the API closes the account and cancels the subscription at once). */
export async function requestDeletion(): Promise<Me> {
  return toMe(await apiFetch<MePayload>("/me", { method: "DELETE" }));
}

export async function restoreAccount(): Promise<Me> {
  return toMe(await apiFetch<MePayload>("/me/restore", { method: "POST" }));
}
