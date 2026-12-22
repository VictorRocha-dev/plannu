package com.yelvo.plannu.billing.internal.rules;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.time.Duration;
import java.time.Instant;

/**
 * What a subscription allows at a given instant. Port of accessOf in web/src/server/billing/access.ts:
 * <ul>
 * <li>TRIALING: full until the trial ends, then read only;
 * <li>ACTIVE: full until the paid period ends plus the same grace days, whatever else the row says (a paid month must not
 * give access forever; a renewal webhook moves the end forward);
 * <li>COMP: full, with no end;
 * <li>PAST_DUE: full for {@link Plan#GRACE_DAYS} days after the paid period (or the trial) ended, then read only;
 * <li>CANCELED: full until the end of what was paid or of the trial, whichever is later;
 * <li>EXPIRED and no subscription at all: read only.
 * </ul>
 */
public final class AccessRules {

	private AccessRules() {
	}

	public static Access accessOf(Subscription subscription, Instant now) {
		if (subscription == null) {
			return Access.READ_ONLY;
		}
		Instant trialEnd = subscription.trialEndsAt();
		Instant periodEnd = BillingDates.endOf(subscription.currentPeriodEnd());
		return switch (subscription.status()) {
			case COMP -> Access.FULL;
			case ACTIVE -> before(periodEnd == null ? null : periodEnd.plus(Duration.ofDays(Plan.GRACE_DAYS)), now);
			case TRIALING -> before(trialEnd, now);
			case PAST_DUE -> {
				Instant due = periodEnd != null ? periodEnd : trialEnd;
				yield before(due == null ? null : due.plus(Duration.ofDays(Plan.GRACE_DAYS)), now);
			}
			case CANCELED -> before(BillingDates.later(periodEnd, trialEnd), now);
			case EXPIRED -> Access.READ_ONLY;
		};
	}

	private static Access before(Instant end, Instant now) {
		return end != null && !now.isAfter(end) ? Access.FULL : Access.READ_ONLY;
	}

}
