package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.entities.StatementSource;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "A statement import with what is left of it.")
public record StatementBatchResponse(UUID id, StatementSource source, String fileName, @Schema(nullable = true) UUID accountId,
		@Schema(nullable = true) UUID cardId, @Schema(nullable = true) String originName, Instant createdAt, int count,
		long incomeCents, long expenseCents, @Schema(nullable = true) LocalDate firstDate, @Schema(nullable = true) LocalDate lastDate) {
}
