package com.yelvo.plannu.billing.internal.rules;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.Optional;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * What each Asaas event does to a subscription, and the checks around the webhook. Port of
 * web/src/server/billing/webhook.ts.
 */
public final class WebhookRules {

	/** Card data and documents never reach the database, even if Asaas sends them. */
	private static final Set<String> SENSITIVE_KEYS = Set.of("creditCard", "creditCardHolderInfo", "creditCardToken", "cpfCnpj", "remoteIp");

	private WebhookRules() {
	}

	/** Constant-time comparison of the received token with the configured one (hashes keep the lengths equal). */
	public static boolean tokenMatches(String received, String expected) {
		if (received == null || received.isEmpty() || expected == null || expected.isEmpty()) {
			return false;
		}
		return MessageDigest.isEqual(sha256(received), sha256(expected));
	}

	private static byte[] sha256(String value) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
		}
		catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

	/** The event as stored in billing_events, without card or document fields at any depth. */
	public static String storedPayload(JsonNode body) {
		return strip(body).toString();
	}

	private static JsonNode strip(JsonNode node) {
		if (node instanceof ObjectNode object) {
			ObjectNode copy = object.objectNode();
			object.properties().forEach(entry -> {
				if (!SENSITIVE_KEYS.contains(entry.getKey())) {
					copy.set(entry.getKey(), strip(entry.getValue()));
				}
			});
			return copy;
		}
		if (node instanceof ArrayNode array) {
			ArrayNode copy = array.arrayNode();
			array.forEach(item -> copy.add(strip(item)));
			return copy;
		}
		return node;
	}

	/** Events that take back what was paid: the money is gone or in dispute. */
	private static final Set<String> REVOKING = Set.of("PAYMENT_REFUNDED", "PAYMENT_REFUND_IN_PROGRESS",
		"PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE", "PAYMENT_AWAITING_CHARGEBACK_REVERSAL",
		"PAYMENT_RECEIVED_IN_CASH_UNDONE");

	/**
	 * Whether the event can be trusted to be about this account's subscription: the customer, when both sides say one, and
	 * for the current subscription the amount of a payment against what Asaas was asked to charge.
	 */
	public static boolean consistent(Subscription row, AsaasEvent event, boolean current) {
		if (event.customerId() != null && row.asaasCustomerId() != null && !event.customerId().equals(row.asaasCustomerId())) {
			return false;
		}
		boolean payment = "PAYMENT_CONFIRMED".equals(event.type()) || "PAYMENT_RECEIVED".equals(event.type());
		// A plan change leaves a charge already generated at the old price: both prices are valid.
		return !(payment && current && event.paymentCents() != null && row.chargeCents() != null
				&& !event.paymentCents().equals(row.chargeCents()) && !event.paymentCents().equals(row.previousChargeCents()));
	}

	/**
	 * The subscription after the event, or empty when the event changes nothing.
	 *
	 * @param current whether the event is about the subscription the account holds now. An older one (replaced, or canceled)
	 *        can still be refunded or charged back, and that takes the paid access back; a payment of it only extends the
	 *        paid period and never reactivates the account; anything else about it is ignored, so its late events cannot
	 *        undo what the current one did.
	 */
	public static Optional<Subscription> transition(Subscription row, AsaasEvent event, LocalDate today, boolean current,
			PlanPrices prices) {
		if (REVOKING.contains(event.type())) {
			// Only the payment that defines the period in force takes it away: the refund of an old month, or of an old
			// subscription, must not erase what a later payment paid for. Without a due date it stays conservative.
			if (!definesCurrentPeriod(row, event, prices)) {
				return Optional.empty();
			}
			// The paid access ends today.
			return Optional.of(row.withStatus(SubscriptionStatus.CANCELED).withPeriodEnd(today));
		}
		return switch (event.type()) {
			case "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED" -> {
				Plan plan = planOf(row, event, prices);
				// The period starts on the due date, so the access follows Asaas' cycle even when the charge is paid early or
				// late. It never moves back.
				LocalDate periodEnd = BillingDates.laterDay(row.currentPeriodEnd(),
					(event.dueDate() != null ? event.dueDate() : today).plusMonths(plan.months()));
				if (!current) {
					yield Optional.of(row.withPeriodEnd(periodEnd));
				}
				Subscription paid = row.withStatus(SubscriptionStatus.ACTIVE).withPlan(plan).withPeriodEnd(periodEnd);
				// The change of plan asked for has started once a charge of the new plan is paid.
				yield Optional.of(plan == row.nextPlan() ? paid.withNextPlan(null, null) : paid);
			}
			case "PAYMENT_OVERDUE" -> {
				if (!current || row.status() == SubscriptionStatus.CANCELED || row.status() == SubscriptionStatus.EXPIRED) {
					yield Optional.empty();
				}
				// An overdue charge of a period already paid (an old one arriving late) does not undo the payment.
				LocalDate due = event.dueDate() != null ? event.dueDate() : today;
				if (row.currentPeriodEnd() != null && due.isBefore(row.currentPeriodEnd())) {
					yield Optional.empty();
				}
				yield Optional.of(row.withStatus(SubscriptionStatus.PAST_DUE));
			}
			// A pending charge removed: nothing is left to pay. An active plan is left alone (Asaas also deletes the pending
			// charges when the subscription goes, and SUBSCRIPTION_DELETED handles that).
			case "PAYMENT_DELETED" -> !current || row.status() == SubscriptionStatus.ACTIVE ? Optional.empty()
					: Optional.of(row.withStatus(SubscriptionStatus.CANCELED));
			case "SUBSCRIPTION_DELETED", "SUBSCRIPTION_INACTIVATED" -> !current || row.status() == SubscriptionStatus.CANCELED
					? Optional.empty() : Optional.of(row.withStatus(SubscriptionStatus.CANCELED));
			default -> Optional.empty();
		};
	}

	private static Plan planOf(Subscription row, AsaasEvent event, PlanPrices prices) {
		Plan plan = event.paymentCents() == null ? null : prices.ofCharge(event.paymentCents()).orElse(null);
		if (plan == null) {
			plan = row.plan() != null ? row.plan() : Plan.MONTHLY;
		}
		return plan;
	}

	/** The period this payment paid for reaches the end of the period in force (or there is nothing to compare). */
	private static boolean definesCurrentPeriod(Subscription row, AsaasEvent event, PlanPrices prices) {
		if (event.dueDate() == null || row.currentPeriodEnd() == null) {
			return true;
		}
		return !event.dueDate().plusMonths(planOf(row, event, prices).months()).isBefore(row.currentPeriodEnd());
	}

}
