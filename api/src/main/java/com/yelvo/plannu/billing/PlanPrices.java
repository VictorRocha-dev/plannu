package com.yelvo.plannu.billing;

import java.util.Optional;

/**
 * What the plans cost, in cents, from {@code plannu.billing.*}. A plan with no price is not offered.
 */
public interface PlanPrices {

	/** What each charge of the plan costs; 0 when the plan is not offered. */
	long chargeCents(Plan plan);

	/** What the plan is worth per month (the charge divided by the months it covers). */
	default long monthlyCents(Plan plan) {
		return chargeCents(plan) / plan.months();
	}

	default boolean offered(Plan plan) {
		return chargeCents(plan) > 0;
	}

	/** The plan of a charge, from its amount in cents (a webhook can arrive before the plan was stored). */
	default Optional<Plan> ofCharge(long cents) {
		for (Plan plan : Plan.values()) {
			if (offered(plan) && chargeCents(plan) == cents) {
				return Optional.of(plan);
			}
		}
		return Optional.empty();
	}

}
