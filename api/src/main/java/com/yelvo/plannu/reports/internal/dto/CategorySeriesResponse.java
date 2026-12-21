package com.yelvo.plannu.reports.internal.dto;

import java.util.List;

public record CategorySeriesResponse(List<PeriodResponse> periods, SeriesSectionResponse expenses,
		SeriesSectionResponse incomes) {
}
