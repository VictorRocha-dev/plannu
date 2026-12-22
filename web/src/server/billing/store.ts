import type { Q } from "@/server/sql";
import type { PlanId } from "@/features/billing/pricing";

/**
 * Billing data in the control database: `subscriptions` (one row per user, created as 'trialing' on sign-up),
 * `billing_events` (Asaas webhook ids already handled) and `users` (name and e-mail for the Asaas customer).
 * Everything goes through this interface over a passed-in Q, so tests run on a temporary database.
 */

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "expired" | "comp";

export interface SubscriptionRecord {
  user_id: string;
  status: SubscriptionStatus;
  plan: PlanId | null;
  /** ISO date or date-time. */
  trial_ends_at: string | null;
  /** YYYY-MM-DD: the last day the paid period covers (in Brasília). */
  current_period_end: string | null;
  asaas_customer_id: string | null;
  asaas_subscription_id: string | null;
  updated_at: string;
}

export type SubscriptionPatch = Partial<Omit<SubscriptionRecord, "user_id" | "updated_at">>;

export interface BillingUser {
  id: string;
  email: string;
  name: string | null;
}

export interface AbandonedTrial {
  user_id: string;
  email: string;
  trial_ends_at: string;
}

export interface BillingStore {
  get(userId: string): Promise<SubscriptionRecord | null>;
  findByAsaasSubscription(asaasSubscriptionId: string): Promise<SubscriptionRecord | null>;
  update(userId: string, patch: SubscriptionPatch, now: Date): Promise<void>;
  user(userId: string): Promise<BillingUser | null>;
  /** Stores a webhook event; false when its id was already stored (a redelivery). */
  recordEvent(event: { id: string; type: string; payload: string }, now: Date): Promise<boolean>;
  /** Drops a stored event whose handling failed, so the redelivery is handled again. */
  forgetEvent(id: string): Promise<void>;
  /** Rows that never paid (no paid period) and are not complimentary. */
  unpaidTrials(): Promise<AbandonedTrial[]>;
}

const COLUMNS = "user_id, status, plan, trial_ends_at, current_period_end, asaas_customer_id, asaas_subscription_id, updated_at";
const PATCHABLE: (keyof SubscriptionPatch)[] = ["status", "plan", "trial_ends_at", "current_period_end", "asaas_customer_id", "asaas_subscription_id"];

export function createBillingStore(q: Q): BillingStore {
  return {
    async get(userId) {
      return (await q.get<SubscriptionRecord>(`SELECT ${COLUMNS} FROM subscriptions WHERE user_id = ?`, [userId])) ?? null;
    },

    async findByAsaasSubscription(asaasSubscriptionId) {
      return (await q.get<SubscriptionRecord>(`SELECT ${COLUMNS} FROM subscriptions WHERE asaas_subscription_id = ?`, [asaasSubscriptionId])) ?? null;
    },

    async update(userId, patch, now) {
      const keys = PATCHABLE.filter((key) => key in patch);
      const sets = [...keys.map((key) => `${key} = ?`), "updated_at = ?"];
      const args = [...keys.map((key) => patch[key] ?? null), now.toISOString(), userId];
      const { changes } = await q.run(`UPDATE subscriptions SET ${sets.join(", ")} WHERE user_id = ?`, args);
      if (changes === 0) throw new Error("Assinatura não encontrada para o usuário.");
    },

    async user(userId) {
      return (await q.get<BillingUser>("SELECT id, email, name FROM users WHERE id = ?", [userId])) ?? null;
    },

    async recordEvent(event, now) {
      const { changes } = await q.run("INSERT INTO billing_events (id, type, payload, received_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING", [
        event.id,
        event.type,
        event.payload,
        now.toISOString(),
      ]);
      return changes > 0;
    },

    async forgetEvent(id) {
      await q.run("DELETE FROM billing_events WHERE id = ?", [id]);
    },

    async unpaidTrials() {
      return q.all<AbandonedTrial>(
        `SELECT s.user_id, u.email, s.trial_ends_at FROM subscriptions s JOIN users u ON u.id = s.user_id
         WHERE s.status IN ('trialing', 'expired', 'canceled', 'past_due') AND s.current_period_end IS NULL AND s.trial_ends_at IS NOT NULL
         ORDER BY s.trial_ends_at`,
      );
    },
  };
}
