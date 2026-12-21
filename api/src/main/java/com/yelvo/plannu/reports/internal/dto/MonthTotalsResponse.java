package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Month totals as the home shows them (cash basis): incomes and expenses on accounts, plus each card "
	+ "invoice due in the month. Transfers and balance adjustments are left out.")
public record MonthTotalsResponse(long incomeCents, @Schema(description = "Negative.") long expenseCents) {
}
