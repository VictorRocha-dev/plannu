package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

public record AdjustmentResponse(@Schema(description = "What was added to the balance, in cents. 0 when it already matched.")
		long deltaCents,
		@Schema(description = "The adjustment posted; null when the balance already matched.", nullable = true)
		TransactionResponse transaction) {
}
