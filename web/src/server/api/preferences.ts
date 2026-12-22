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
