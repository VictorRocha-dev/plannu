package com.yelvo.plannu.reports.internal.dto;

import java.util.List;

public record CommitmentsResponse(List<CommitmentMonthResponse> months, List<InstallmentPlanResponse> plans,
		List<FixedExpenseResponse> fixed) {
}
