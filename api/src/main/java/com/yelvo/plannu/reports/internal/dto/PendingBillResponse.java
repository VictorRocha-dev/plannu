package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "An unpaid item or a card invoice still owing, for \"A pagar\" and \"A receber\".")
public record PendingBillResponse(PendingKind kind, @Schema(description = "\"t{transaction id}\" or \"i{card id}-{month}\".") String id,
		String description, LocalDate date, @Schema(description = "Signed: what is owed is negative.") long amountCents,
		@Schema(nullable = true) UUID categoryId, @Schema(nullable = true) UUID cardId,
		@Schema(nullable = true) UUID transactionId, boolean overdue) {
}
