import "server-only";
import { getControl } from "@/server/control/db";
import { pageUser, requireUser } from "@/server/session";
import { sql } from "@/server/sql";
import { asaasFromEnv, type AsaasClient } from "./asaas";
import { createBillingStore, type BillingStore } from "./store";

// The one place billing meets the multi-tenant runtime: the control database and the signed-in user.
// Everything else in src/server/billing takes a BillingStore and an AsaasClient as arguments.

export async function billingStore(): Promise<BillingStore> {
  return createBillingStore(sql(await getControl()));
}

/** The signed-in user's billing context. Throws UnauthorizedError without a session (actions, the banner). */
export async function currentBilling(): Promise<{ store: BillingStore; userId: string }> {
  const [store, user] = await Promise.all([billingStore(), requireUser()]);
  return { store, userId: user.userId };
}

/** currentBilling for pages: sends to the login (or the "Criar conta" step) instead of throwing. */
export async function pageBilling(): Promise<{ store: BillingStore; userId: string }> {
  const [store, user] = await Promise.all([billingStore(), pageUser()]);
  return { store, userId: user.userId };
}

/** The Asaas client of the environment; throws AsaasError("config") without ASAAS_API_KEY. */
export const billingAsaas = (): AsaasClient => asaasFromEnv();
