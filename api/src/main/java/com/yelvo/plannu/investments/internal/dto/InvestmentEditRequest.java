package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "Name, kind and yield of an investment. The class, the symbol and the account stay.")
public record InvestmentEditRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Schema(nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) FixedProduct product, @Schema(nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) @Valid TermsRequest terms) {
}
