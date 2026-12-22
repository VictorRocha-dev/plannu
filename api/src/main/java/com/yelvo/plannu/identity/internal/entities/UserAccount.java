package com.yelvo.plannu.identity.internal.entities;

import com.yelvo.plannu.identity.AccountState;
import com.yelvo.plannu.identity.internal.rules.DeletionRules;
import java.time.Instant;

/**
 * What identity keeps about a person besides who they are: the terms they accepted and where the deletion of the account is.
 *
 * @param deletionScheduledFor when the data goes; null while the account is not being deleted
 * @param purgeStartedAt when the job took the account; from then on it cannot be restored
 */
public record UserAccount(String name, String termsVersion, Instant termsAcceptedAt, Instant deletionRequestedAt,
		Instant deletionScheduledFor, Instant purgeStartedAt) {

	public AccountState state() {
		return DeletionRules.stateOf(deletionScheduledFor, purgeStartedAt);
	}

	public boolean deletionScheduled() {
		return deletionScheduledFor != null;
	}

}
