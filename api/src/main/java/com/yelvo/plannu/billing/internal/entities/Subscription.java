package com.yelvo.plannu.billing.internal.entities;

import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.time.LocalDate;
import java.util.UUID;

/**
 * The subscription of one account, kept in its personal workspace.
 *
 * @param currentPeriodEnd the last day the paid period covers (the whole day, in Brasilia)
 * @param chargeCents what Asaas was asked to charge each period; null for a subscription made before it was kept
 * @param paymentMethod how the account pays; null before the first subscription
 * @param cardBrand the brand of the card on file (never more than that and the last four digits)
 * @param nextPlan a plan change that starts with the next period
 * @param previousChargeCents the price before the last plan change, still valid for a charge already generated
 */
public record Subscription(UUID workspaceId, UUID userId, SubscriptionStatus status, Plan plan, LocalDate currentPeriodEnd,
		String asaasCustomerId, String asaasSubscriptionId, Long chargeCents, PaymentMethod paymentMethod, String cardBrand,
		String cardLast4, Plan nextPlan, Long previousChargeCents) {

	public Subscription(UUID workspaceId, UUID userId, SubscriptionStatus status, Plan plan, LocalDate currentPeriodEnd,
			String asaasCustomerId, String asaasSubscriptionId, Long chargeCents) {
		this(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents, null, null, null,
			null, null);
	}

	public Subscription withStatus(SubscriptionStatus value) {
		return new Subscription(workspaceId, userId, value, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	public Subscription withPlan(Plan value) {
		return new Subscription(workspaceId, userId, status, value, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	public Subscription withPeriodEnd(LocalDate value) {
		return new Subscription(workspaceId, userId, status, plan, value, asaasCustomerId, asaasSubscriptionId, chargeCents,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	public Subscription withCustomer(String value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, value, asaasSubscriptionId, chargeCents,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	public Subscription withAsaasSubscription(String value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, value, chargeCents,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	public Subscription withChargeCents(Long value) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, value,
			paymentMethod, cardBrand, cardLast4, nextPlan, previousChargeCents);
	}

	/** The way of paying; the card fields are kept only for a card and cleared otherwise. */
	public Subscription withPayment(PaymentMethod method, String brand, String last4) {
		boolean card = method == PaymentMethod.CREDIT_CARD;
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents,
			method, card ? brand : null, card ? last4 : null, nextPlan, previousChargeCents);
	}

	public Subscription withNextPlan(Plan value, Long previousCharge) {
		return new Subscription(workspaceId, userId, status, plan, currentPeriodEnd, asaasCustomerId, asaasSubscriptionId, chargeCents,
			paymentMethod, cardBrand, cardLast4, value, previousCharge);
	}

}
