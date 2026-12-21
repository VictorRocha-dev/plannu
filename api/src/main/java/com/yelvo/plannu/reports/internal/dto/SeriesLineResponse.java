package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record SeriesLineResponse(String key, String name, String color, @Schema(nullable = true) String icon,
		@Schema(description = "One magnitude per period, in the order of the periods.") List<Long> valuesCents) {
}
