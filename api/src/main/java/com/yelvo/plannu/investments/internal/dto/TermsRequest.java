package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.IndexKind;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

@Schema(description = "What a fixed income investment yields.")
public record TermsRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) IndexKind index,
		@Schema(description = "Share of the CDI or Selic (1 = 100%, at most 5); rate a year for PREFIXED (at most 1); rate a "
			+ "year above the IPCA for IPCA. Unused for SAVINGS.")
		@NotNull(message = ValidationMessages.INVALID_INPUT)
		@DecimalMin(value = "-1", message = ValidationMessages.INVALID_INPUT)
		@DecimalMax(value = "1000", message = ValidationMessages.INVALID_INPUT) Double rate,
		@Schema(description = "It stops yielding on this day. Null = no end.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) LocalDate maturity) {
}
