package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "How a month is cut into the rows of a report: days, Monday to Sunday weeks, the 12 months ending "
	+ "in it, or the whole month as a single row.")
public enum Granularity {
	DAILY, WEEKLY, MONTHLY, CUMULATIVE
}
