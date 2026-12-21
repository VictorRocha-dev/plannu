package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "Totals of a main category (or of a tag): its subcategories come inside, the group's own items last.")
public record ReportGroupResponse(@Schema(description = "The category id, or \"none\" for \"Sem categoria\".") String key,
		String name, String color, @Schema(nullable = true) String icon,
		@Schema(description = "A magnitude: positive for expenses and for incomes.") long totalCents,
		@Schema(description = "totalCents over the total of the section; 0 when the section is at zero.") double share,
		List<ReportChildResponse> children) {
}
