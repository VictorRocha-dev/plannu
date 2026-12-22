package com.yelvo.plannu.investments.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

public record InvestmentAccountResponse(UUID id, String name, @Schema(nullable = true) String institution,
		@Schema(nullable = true) String color, @Schema(description = "Balance of the paid transactions, in cents.") long balanceCents,
		boolean includeInTotal, boolean archived) {
}
