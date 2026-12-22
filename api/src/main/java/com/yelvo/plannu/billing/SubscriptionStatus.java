package com.yelvo.plannu.billing;

/**
 * Where an account is in its subscription. COMP is a courtesy: full access, never charged, never changed by Asaas.
 */
public enum SubscriptionStatus {
	TRIALING,
	ACTIVE,
	PAST_DUE,
	CANCELED,
	EXPIRED,
	COMP
}
