package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "A transaction behind a total. Money is signed cents: expenses are negative. Details come from GET /transactions/{id}.")
public record ReportRowResponse(UUID id, String description, @Schema(description = "The day the report counts it on.") LocalDate reportDate,
		LocalDate date, long amountCents, boolean paid, @Schema(nullable = true) UUID accountId,
		@Schema(nullable = true) UUID cardId, @Schema(nullable = true) Integer installmentNumber,
		@Schema(nullable = true) Integer installmentTotal) {
}
