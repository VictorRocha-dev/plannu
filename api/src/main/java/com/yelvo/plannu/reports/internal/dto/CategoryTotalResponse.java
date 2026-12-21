package com.yelvo.plannu.reports.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

public record CategoryTotalResponse(@Schema(description = "Null: \"Sem categoria\".", nullable = true) UUID categoryId,
		@Schema(description = "Signed: expenses are negative.") long totalCents, long count) {
}
