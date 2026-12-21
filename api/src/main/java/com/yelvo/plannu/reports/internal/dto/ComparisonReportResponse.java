package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Categories of the second month against the first month, or against the mean of the six months "
	+ "before it.")
public record ComparisonReportResponse(@Schema(example = "2026-11") String first, @Schema(example = "2026-12") String second,
		@Schema(description = "The day both sides stop at (included); null when whole months are compared.", nullable = true)
		Integer day, ComparisonSectionResponse expenses, ComparisonSectionResponse incomes) {
}
