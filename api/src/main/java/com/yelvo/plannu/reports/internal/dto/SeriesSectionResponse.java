package com.yelvo.plannu.reports.internal.dto;

import java.util.List;

public record SeriesSectionResponse(ReportKind kind, List<SeriesLineResponse> lines) {
}
