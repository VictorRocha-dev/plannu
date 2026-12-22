package com.yelvo.plannu.billing.internal.dto;

import com.yelvo.plannu.billing.Courtesy;
import com.yelvo.plannu.billing.PaymentMethod;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.rules.Access;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

@Schema(description = "The subscription of the signed-in account. On a server you host yourself (enabled false) there is no "
	+ "subscription: access is always FULL and the other fields are empty.")
public record BillingResponse(
		@Schema(description = "false: this server does not charge, and nothing is blocked") boolean enabled,
		@Schema(nullable = true) SubscriptionStatus status,
		Access access,
		@Schema(nullable = true, description = "Why the access is free (status COMP): OWNER (admin role), GRANTED (by e-mail in the panel), "
			+ "CONFIGURATION. Hide everything about subscribing when it is set.") Courtesy courtesy,
		@Schema(nullable = true, description = "Last day of a granted courtesy; empty: no end") LocalDate courtesyEndsOn,
		@Schema(nullable = true) Plan plan,
		@Schema(nullable = true, description = "How the account pays") PaymentMethod method,
		@Schema(nullable = true, description = "The card on file: brand and last four digits only") Card card,
		@Schema(nullable = true, description = "Last day of the paid period") LocalDate periodEndsOn,
		@Schema(nullable = true, description = "The next charge, when the subscription is on") NextCharge nextCharge,
		@Schema(nullable = true, description = "A plan change that starts with the next period") Plan nextPlan,
		@Schema(description = "The CPF was already given (an Asaas customer exists)") boolean hasCustomer,
		boolean canCancel,
		@Schema(description = "A subscription was made and its first payment has not been seen yet: show the waiting state; "
			+ "the answer is refreshed from Asaas, so polling this endpoint every few seconds is enough") boolean awaitingPayment,
		@Schema(description = "The plans that can be subscribed to, with their prices") List<PlanOption> plans,
		@Schema(nullable = true) PendingPaymentResponse pendingPayment) {

	public record NextCharge(LocalDate date, long cents) {
	}

	@Schema(name = "CardOnFile", description = "Brand and last four digits only")
	public record Card(String brand, String last4) {
	}

	@Schema(description = "A plan and its price, in cents")
	public record PlanOption(Plan id, String label, int months, long chargeCents, long monthlyCents,
			@Schema(description = "How much cheaper than paying the shortest plan for the same months, in percent") int savingsPercent) {

		public static List<PlanOption> offered(PlanPrices prices) {
			long monthly = prices.chargeCents(Plan.MONTHLY);
			return java.util.Arrays.stream(Plan.values()).filter(prices::offered)
				.map(plan -> new PlanOption(plan, plan.label(), plan.months(), prices.chargeCents(plan), prices.monthlyCents(plan),
					monthly > 0 && plan.months() > 1 ? (int) Math.round(100.0 - 100.0 * prices.chargeCents(plan) / (monthly * plan.months())) : 0))
				.toList();
		}

	}

}
