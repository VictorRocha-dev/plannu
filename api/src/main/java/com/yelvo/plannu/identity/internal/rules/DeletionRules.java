package com.yelvo.plannu.identity.internal.rules;

import com.yelvo.plannu.identity.AccountState;
import java.time.Duration;
import java.time.Instant;

/**
 * The arithmetic of account deletion, apart from the database and the clock so it can be tested alone.
 */
public final class DeletionRules {

	private DeletionRules() {
	}

	/** The state of an account from its two deletion timestamps (null when not set). */
	public static AccountState stateOf(Instant scheduledFor, Instant purgeStartedAt) {
		if (scheduledFor == null) {
			return AccountState.ACTIVE;
		}
		return purgeStartedAt == null ? AccountState.DELETION_SCHEDULED : AccountState.DELETING;
	}

	/**
	 * How long to wait after the n-th failed attempt (1 for the first): the base, doubled each time, never beyond the maximum.
	 */
	public static Duration retryDelay(int attempts, Duration base, Duration max) {
		Duration delay = base;
		for (int i = 1; i < attempts && delay.compareTo(max) < 0; i++) {
			delay = delay.multipliedBy(2);
		}
		return delay.compareTo(max) > 0 ? max : delay;
	}

}
