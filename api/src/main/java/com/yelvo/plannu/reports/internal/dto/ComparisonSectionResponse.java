package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

public record ComparisonSectionResponse(ReportKind kind, long nowCents, long beforeCents, long diffCents,
		@Schema(nullable = true) Double change, List<ComparisonGroupResponse> up, List<ComparisonGroupResponse> down,
		List<ComparisonGroupResponse> same) {
}
