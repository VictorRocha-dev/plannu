package com.yelvo.plannu.admin.internal.dto;

import com.yelvo.plannu.billing.SubscriptionStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;

@Schema(description = "How many accounts are in each subscription status and what the paying ones are worth. Counts, cents and dates only.")
public record SubscriptionSummaryResponse(
		@Schema(description = "Every status, with zero for the empty ones") List<StatusCount> byStatus,
		@Schema(description = "What the ACTIVE accounts pay per month, in cents (a yearly plan counts as a twelfth)") long expectedMonthlyRevenueCents,
		@Schema(description = "Paid accounts whose period ends in the next 7 days (a renewal due, or a canceled account about to lose access)") long periodsEndingInSevenDays,
		@Schema(description = "New accounts per Brasília day, the last 30 days ending today, oldest first") List<DailyAccounts> newAccounts) {

	public record StatusCount(SubscriptionStatus status, long accounts) {
	}

	public record DailyAccounts(LocalDate day, long accounts) {
	}

}
