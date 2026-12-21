package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

@Schema(description = "A card with its current invoice and available limit.")
public record CardSummaryResponse(UUID id, String name, long limitCents, int closingDay, int dueDay,
		@Schema(description = "The oldest invoice still owing up to the current one, or the current one.", example = "2027-01")
		String currentInvoice,
		long currentTotalCents, long currentPaidCents,
		@Schema(description = "Limit minus what is owed up to the current invoice and future installments "
			+ "(future fixed charges do not hold limit).")
		long availableCents) {
}
