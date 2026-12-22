package com.yelvo.plannu.billing.internal.entities;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * The subscription of one account, kept in its personal workspace.
 *
 * @param trialEndsAt the instant the trial ends
 * @param currentPeriodEnd the last day the paid period covers (the whole day, in Brasília)
 */
public record Subscription(UUID workspaceId, UUID userId, SubscriptionStatus status, Plan plan, Instant trialEndsAt,
		LocalDate currentPeriodEnd, String asaasCustomerId, String asaasSubscriptionId) {

	public Subscription withStatus(SubscriptionStatus value) {
		return new Subscription(workspaceId, userId, value, plan, trialEndsAt, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId);
	}

	public Subscription withPlan(Plan value) {
		return new Subscription(workspaceId, userId, status, value, trialEndsAt, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId);
	}

	public Subscription withPeriodEnd(LocalDate value) {
		return new Subscription(workspaceId, userId, status, plan, trialEndsAt, value, asaasCustomerId, asaasSubscriptionId);
	}

	public Subscription withCustomer(String value) {
		return new Subscription(workspaceId, userId, status, plan, trialEndsAt, currentPeriodEnd, value, asaasSubscriptionId);
	}

	public Subscription withAsaasSubscription(String value) {
		return new Subscription(workspaceId, userId, status, plan, trialEndsAt, currentPeriodEnd, asaasCustomerId, value);
	}

}
