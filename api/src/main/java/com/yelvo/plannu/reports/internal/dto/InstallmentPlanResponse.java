package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

@Schema(description = "An installment plan that still has installments to pay, described by its next one.")
public record InstallmentPlanResponse(String key, String description, @Schema(nullable = true) UUID categoryId,
		@Schema(nullable = true) UUID accountId, @Schema(nullable = true) UUID cardId,
		@Schema(description = "Value of the next installment.") long amountCents,
		@Schema(nullable = true) Integer nextNumber, @Schema(nullable = true) Integer count,
		@Schema(description = "How many installments remain.") long left,
		@Schema(description = "What the remaining installments add up to.") long owedCents,
		@Schema(description = "Month the last one is charged.", example = "2027-03") String lastMonth) {
}
