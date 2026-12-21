package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "A fixed expense that is still to be paid, by its next occurrence.")
public record FixedExpenseResponse(String key, String description, @Schema(nullable = true) UUID categoryId,
		@Schema(nullable = true) UUID accountId, @Schema(nullable = true) UUID cardId, long amountCents,
		LocalDate nextDate) {
}
