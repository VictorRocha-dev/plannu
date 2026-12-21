package com.yelvo.plannu.reports.internal.dto;

import java.util.List;

public record ReportSectionResponse(ReportKind kind, long totalCents, List<ReportGroupResponse> groups) {
}
