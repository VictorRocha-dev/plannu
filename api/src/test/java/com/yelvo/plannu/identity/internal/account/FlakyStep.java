package com.yelvo.plannu.identity.internal.account;

import com.yelvo.plannu.identity.AccountDeletionStep;
import com.yelvo.plannu.identity.UserRef;

/**
 * A module that breaks on demand when the account is closed (not an Asaas failure: something the app did not foresee).
 */
public class FlakyStep implements AccountDeletionStep {

	public volatile boolean failing;

	@Override
	public void stopOutsideActivity(UserRef user) {
		if (failing) {
			throw new IllegalStateException("boom");
		}
	}

}
