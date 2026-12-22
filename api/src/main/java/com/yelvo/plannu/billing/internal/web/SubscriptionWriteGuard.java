package com.yelvo.plannu.billing.internal.web;

import com.yelvo.plannu.billing.WriteGuard;
import com.yelvo.plannu.billing.internal.rules.Access;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.CurrentUser;
import com.yelvo.plannu.shared.web.ProblemException;
import org.springframework.stereotype.Component;

/**
 * The write check for callers that bypass the interceptor (see {@link WriteAccessInterceptor}): same rule, same 402.
 */
@Component
class SubscriptionWriteGuard implements WriteGuard {

	private final SubscriptionService subscriptions;
	private final CurrentUser currentUser;

	SubscriptionWriteGuard(SubscriptionService subscriptions, CurrentUser currentUser) {
		this.subscriptions = subscriptions;
		this.currentUser = currentUser;
	}

	@Override
	public void requireFullAccess() {
		if (subscriptions.enabled() && subscriptions.accessOf(currentUser.require()) == Access.READ_ONLY) {
			throw ProblemException.paymentRequired(WriteAccessInterceptor.CODE, WriteAccessInterceptor.MESSAGE);
		}
	}

}
