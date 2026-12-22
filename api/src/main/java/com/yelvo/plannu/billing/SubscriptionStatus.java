package com.yelvo.plannu.billing;

/**
 * Where an account is in its subscription. COMP is a courtesy: full access, never charged, never changed by Asaas.
 */
public enum SubscriptionStatus {
	/** No subscription yet: a new account reads and exports, and writes once it pays. */
	NONE,
	ACTIVE,
	PAST_DUE,
	CANCELED,
	EXPIRED,
	COMP
}
