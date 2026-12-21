package com.yelvo.plannu.planning.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "A help for who already has history: the average income of the last full months that had any.")
public record UsualIncomeResponse(
	@Schema(description = "Average income of a month, in whole R$ 100 (10000 cents).") long cents,
	@Schema(description = "How many months the average was made of.") int months) {
}
