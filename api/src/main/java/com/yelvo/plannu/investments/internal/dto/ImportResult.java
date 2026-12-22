package com.yelvo.plannu.investments.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

@Schema(description = "What an import of investments brought in, as one batch that can be undone.")
public record ImportResult(UUID batchId, int investments, int moves, int assets,
		@Schema(description = "Proventos of the moves imported, in cents.") long dividendsCents) {
}
