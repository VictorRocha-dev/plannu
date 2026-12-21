package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

@Schema(description = "One transaction with its place in its series, for a pager.")
public record TransactionDetailsResponse(TransactionResponse transaction, @Schema(nullable = true) UUID previousId,
		@Schema(nullable = true) UUID nextId) {
}
