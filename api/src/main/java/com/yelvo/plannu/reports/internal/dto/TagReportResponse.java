package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

public record TagReportResponse(ReportSectionResponse expenses, ReportSectionResponse incomes,
		@Schema(description = "Some transaction has more than one tag, so the tag totals add up to more than the money moved.")
		boolean sharedTags) {
}
