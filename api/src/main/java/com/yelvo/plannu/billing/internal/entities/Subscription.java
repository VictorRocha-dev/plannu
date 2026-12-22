package com.yelvo.plannu.billing.internal.entities;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.time.LocalDate;
import java.util.UUID;

/**
 * The subscription of one account, kept in its personal workspace.
 *
 * @param currentPeriodEnd the last day the paid period covers (the whole day, in Brasilia)
 * @param chargeCents what Asaas was asked to charge each period; null for a subscription made before it was kept
 */
public record Subscription(UUID workspaceId, UUID userId, SubscriptionStatus status, Plan plan, LocalDate currentPeriodEnd,
		String asaasCustomerId, String asaasSubscriptionId, Long chargeCents) {

	public Subscription withStatus(SubscriptionStatus value) {
		return new Subscription(workspaceId, userId, value, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents);
	}

	public Subscription withPlan(Plan value) {
		return new Subscription(workspaceId, userId, status, value, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents);
	}

	public Subscription withPeriodEnd(LocalDate value) {
		return new Subscription(workspaceId, userId, status, plan, value, asaasCustomerId, asaasSubscriptionId, chargeCents);
	}

	public Subscription withCustomer(String value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, value, asaasSubscriptionId, chargeCents);
	}

	public Subscription withAsaasSubscription(String value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, value, chargeCents);
	}

	public Subscription withChargeCents(Long value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, value);
	}

}
