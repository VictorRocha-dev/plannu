package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "An account opened for investments, out of the Saldo Geral.")
public record NewInvestmentAccountRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Size(max = 120, message = ValidationMessages.INVALID_INPUT) String institution,
	@Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color) {
}
