import "server-only";
import { apiFetch } from "../api-client";
import type { Schemas } from "./types";

// Display preferences of Configurações from the Spring API (newest first and no daily balance until saved).

export type ListOrder = "asc" | "desc";

export type Preferences = {
  /** Order of the days in Lançamentos. */
  transactionsOrder: ListOrder;
  /** Shows the balance at the end of each day in Lançamentos. */
  dailyBalance: boolean;
};

/** What GET and PUT /preferences answer (PreferencesResponse in preferences/internal/dto; the contract does not describe it yet). */
type PreferencesPayload = { transactionsOrder: Schemas["PreferencesRequest"]["transactionsOrder"]; dailyBalance: boolean };

const toPreferences = (p: PreferencesPayload): Preferences => ({ transactionsOrder: p.transactionsOrder === "ASC" ? "asc" : "desc", dailyBalance: p.dailyBalance });

export async function readPreferences(): Promise<Preferences> {
  return toPreferences(await apiFetch<PreferencesPayload>("/preferences"));
}

export async function savePreferences({ transactionsOrder, dailyBalance }: Preferences): Promise<void> {
  await apiFetch("/preferences", {
    method: "PUT",
    json: { transactionsOrder: transactionsOrder.toUpperCase() as PreferencesPayload["transactionsOrder"], dailyBalance } satisfies Partial<Schemas["PreferencesRequest"]>,
  });
}

/** Where the workspace stands with the first-use guide (OnboardingResponse in preferences/internal/dto). */
export type OnboardingStatus = "pending" | "dismissed" | "done";

const toOnboarding = (p: Schemas["OnboardingResponse"]): OnboardingStatus => p.status.toLowerCase() as OnboardingStatus;

export async function readOnboarding(): Promise<OnboardingStatus> {
  return toOnboarding(await apiFetch<Schemas["OnboardingResponse"]>("/preferences/onboarding"));
}

export async function saveOnboarding(status: OnboardingStatus): Promise<void> {
  await apiFetch("/preferences/onboarding", { method: "PUT", json: { status: status.toUpperCase() as Schemas["OnboardingRequest"]["status"] } satisfies Schemas["OnboardingRequest"] });
}
