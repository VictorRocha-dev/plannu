package com.yelvo.plannu.admin.internal.services;

import com.yelvo.plannu.admin.internal.dto.CancellationFeedbackResponse;
import com.yelvo.plannu.admin.internal.dto.SubscriptionSummaryResponse;
import com.yelvo.plannu.admin.internal.repositories.AdminRepository;
import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.PlanPrices;
import com.yelvo.plannu.billing.SubscriptionStatus;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/**
 * The numbers of the first panel: accounts per status, what the paying ones are worth, paid periods about to end, new accounts.
 */
@Service
public class SubscriptionSummaryService {

	static final int ENDING_WINDOW_DAYS = 7;
	static final int SIGNUP_DAYS = 30;
	static final int NEWEST_FEEDBACK = 50;

	private final AdminRepository admin;
	private final PlanPrices prices;

	SubscriptionSummaryService(AdminRepository admin, PlanPrices prices) {
		this.admin = admin;
		this.prices = prices;
	}

	public List<CancellationFeedbackResponse> cancellationFeedback() {
		return admin.cancellationFeedback(NEWEST_FEEDBACK);
	}

	public SubscriptionSummaryResponse summary() {
		Map<SubscriptionStatus, Long> perStatus = new EnumMap<>(SubscriptionStatus.class);
		long revenue = 0;
		for (AdminRepository.StatusPlanCount row : admin.subscriptionCounts()) {
			SubscriptionStatus status = SubscriptionStatus.valueOf(row.status());
			perStatus.merge(status, row.accounts(), Long::sum);
			if (status == SubscriptionStatus.ACTIVE && row.plan() != null) {
				revenue += row.accounts() * prices.monthlyCents(Plan.valueOf(row.plan()));
			}
		}
		List<SubscriptionSummaryResponse.StatusCount> byStatus = Arrays.stream(SubscriptionStatus.values())
			.map(status -> new SubscriptionSummaryResponse.StatusCount(status, perStatus.getOrDefault(status, 0L))).toList();
		List<SubscriptionSummaryResponse.DailyAccounts> signups = admin.signupsPerDay(SIGNUP_DAYS).stream()
			.map(day -> new SubscriptionSummaryResponse.DailyAccounts(day.day(), day.accounts())).toList();
		return new SubscriptionSummaryResponse(byStatus, revenue, admin.periodsEnding(ENDING_WINDOW_DAYS), signups);
	}

}
