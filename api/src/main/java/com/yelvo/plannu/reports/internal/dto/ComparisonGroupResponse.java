package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record ComparisonGroupResponse(String key, String name, String color, @Schema(nullable = true) String icon,
		long nowCents, long beforeCents, long diffCents,
		@Schema(description = "diffCents over beforeCents; null when there was nothing to compare with.", nullable = true)
		Double change, List<ComparisonChildResponse> children) {
}
