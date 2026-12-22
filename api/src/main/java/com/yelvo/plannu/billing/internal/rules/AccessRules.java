package com.yelvo.plannu.billing.internal.rules;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.time.Duration;
import java.time.Instant;

/**
 * What a subscription allows at a given instant. Port of accessOf in web/src/server/billing/access.ts, without the trial:
 * <ul>
 * <li>NONE (no subscription yet), EXPIRED and no row at all: read only;
 * <li>COMP: full, with no end;
 * <li>ACTIVE: full until the paid period ends plus {@link Plan#GRACE_DAYS} days, whatever else the row says (a paid month
 * must not give access forever; a renewal webhook moves the end forward);
 * <li>PAST_DUE: full for the same grace days after the paid period ended, then read only;
 * <li>CANCELED: full until the end of what was paid.
 * </ul>
 */
public final class AccessRules {

	private AccessRules() {
	}

	public static Access accessOf(Subscription subscription, Instant now) {
		if (subscription == null) {
			return Access.READ_ONLY;
		}
		Instant periodEnd = BillingDates.endOf(subscription.currentPeriodEnd());
		return switch (subscription.status()) {
			case COMP -> Access.FULL;
			case ACTIVE, PAST_DUE -> before(periodEnd == null ? null : periodEnd.plus(Duration.ofDays(Plan.GRACE_DAYS)), now);
			case CANCELED -> before(periodEnd, now);
			case NONE, EXPIRED -> Access.READ_ONLY;
		};
	}

	private static Access before(Instant end, Instant now) {
		return end != null && !now.isAfter(end) ? Access.FULL : Access.READ_ONLY;
	}

}
