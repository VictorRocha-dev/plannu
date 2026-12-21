package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "A subcategory of a group (or the group's own items, isParent), with the transactions behind it, newest first.")
public record ReportChildResponse(String key, String name, boolean isParent,
		@Schema(description = "A magnitude: positive for expenses and for incomes.") long totalCents,
		List<ReportRowResponse> rows) {
}
