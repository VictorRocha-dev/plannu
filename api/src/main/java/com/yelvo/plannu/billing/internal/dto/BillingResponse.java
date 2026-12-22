package com.yelvo.plannu.billing.internal.dto;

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
		@Schema(nullable = true) Plan plan,
		@Schema(nullable = true, description = "Last day of the paid period") LocalDate periodEndsOn,
		@Schema(nullable = true, description = "The next charge Asaas will make, when the subscription is on") NextCharge nextCharge,
		@Schema(description = "The CPF was already given (an Asaas customer exists)") boolean hasCustomer,
		boolean canCancel,
		@Schema(description = "A subscription was made and its first payment has not been seen yet: show the waiting state; "
			+ "the answer is refreshed from Asaas, so polling this endpoint every few seconds is enough") boolean awaitingPayment,
		@Schema(description = "The plans that can be subscribed to, with their prices") List<PlanOption> plans) {

	public record NextCharge(LocalDate date, long cents) {
	}

	@Schema(description = "A plan and its price, in cents")
	public record PlanOption(Plan id, String label, int months, long chargeCents, long monthlyCents) {

		public static List<PlanOption> offered(PlanPrices prices) {
			return java.util.Arrays.stream(Plan.values()).filter(prices::offered)
				.map(plan -> new PlanOption(plan, plan.label(), plan.months(), prices.chargeCents(plan), prices.monthlyCents(plan)))
				.toList();
		}

	}

}
