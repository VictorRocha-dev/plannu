import "server-only";
import { authBypassed } from "@/server/auth-mode";
import { ABANDONED_TRIAL_DAYS, PAST_DUE_GRACE_DAYS } from "@/features/billing/pricing";
import { endOf, later, plusDays } from "./dates";
import type { AbandonedTrial, BillingStore, SubscriptionRecord } from "./store";

export type Access = "full" | "read_only";

/**
 * What a subscription allows at `now`:
 * - trialing: full until trial_ends_at;
 * - active, comp: full;
 * - past_due: full for PAST_DUE_GRACE_DAYS after the paid period (or the trial) ended, then read-only;
 * - canceled: full until the end of what was paid (current_period_end) or of the trial, whichever is later;
 * - expired, unknown or missing: read-only.
 */
export function accessOf(subscription: Pick<SubscriptionRecord, "status" | "trial_ends_at" | "current_period_end"> | null | undefined, now: Date): Access {
  if (!subscription) return "read_only";
  const trialEnd = endOf(subscription.trial_ends_at);
  const periodEnd = endOf(subscription.current_period_end);
  const before = (end: Date | null): Access => (end && now <= end ? "full" : "read_only");
  switch (subscription.status) {
    case "active":
    case "comp":
      return "full";
    case "trialing":
      return before(trialEnd);
    case "past_due": {
      const due = periodEnd ?? trialEnd;
      return before(due && plusDays(due, PAST_DUE_GRACE_DAYS));
    }
    case "canceled":
      return before(later(periodEnd, trialEnd));
    default:
      return "read_only";
  }
}

/** pt-BR text shown by the server actions. */
export const SUBSCRIPTION_REQUIRED_MESSAGE = "Sua assinatura venceu. Assine para continuar editando.";

/** Thrown by requireWritable when the subscription only allows reading. */
export class SubscriptionRequired extends Error {
  readonly code = "subscription_required";
  constructor() {
    super(SUBSCRIPTION_REQUIRED_MESSAGE);
    this.name = "SubscriptionRequired";
  }
}

/** The message of a SubscriptionRequired error, or null for any other error (for an action's catch). */
export const subscriptionErrorMessage = (err: unknown): string | null => (err instanceof SubscriptionRequired ? err.message : null);

/**
 * One call at the top of a server action that changes data: throws SubscriptionRequired when the signed-in user's
 * subscription is read-only (and UnauthorizedError, from requireUser, without a session). The local owner with the
 * login off has no subscription row and is never blocked.
 */
export async function requireWritable(now: Date = new Date()): Promise<void> {
  const { currentBilling } = await import("./runtime");
  const { store, userId } = await currentBilling();
  const row = await store.get(userId);
  if (!row && authBypassed()) return;
  if (accessOf(row, now) === "read_only") throw new SubscriptionRequired();
}

/**
 * Users whose trial ended more than ABANDONED_TRIAL_DAYS ago without ever paying, for a later deletion job.
 * Only lists them; deleting is the job's decision.
 */
export async function abandonedTrials(store: BillingStore, now: Date = new Date()): Promise<AbandonedTrial[]> {
  const cutoff = plusDays(now, -ABANDONED_TRIAL_DAYS);
  return (await store.unpaidTrials()).filter((row) => {
    const end = endOf(row.trial_ends_at);
    return end !== null && end < cutoff;
  });
}
