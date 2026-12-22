package com.yelvo.plannu.ledger.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;

@Schema(description = "How many transactions the workspace has (bill payments and adjustments included) and the date of the oldest.")
public record TransactionStatsResponse(long count, @Schema(nullable = true) LocalDate firstDate) {
}
