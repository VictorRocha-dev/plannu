package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "What is already entered for a month: installments and fixed expenses (magnitudes) and every income.")
public record CommitmentMonthResponse(@Schema(example = "2027-01") String month, long installmentsCents, long fixedCents,
		long totalCents, long incomeCents) {
}
