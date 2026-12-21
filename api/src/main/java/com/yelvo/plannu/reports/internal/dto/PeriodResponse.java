package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

@Schema(description = "A row of a report. start and end bound the sums; the label may name days outside them "
	+ "(the first week of a month is named whole, but only its days inside the month are summed).")
public record PeriodResponse(String key, String label, String shortLabel, LocalDate start, LocalDate end) {
}
