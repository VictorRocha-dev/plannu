package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

@Schema(description = "A new investment with its first buy. A paper already held in the same account gets one more buy "
	+ "instead of a second line.")
public record InvestmentRequest(
	@Schema(description = "An account that holds investments.") @NotNull(message = ValidationMessages.INVALID_INPUT) UUID accountId,
	@NotNull(message = ValidationMessages.INVALID_INPUT) AssetClass assetClass,
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Schema(description = "Quoted classes only.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED)
	@Size(max = 40, message = ValidationMessages.INVALID_INPUT) String symbol,
	@Schema(description = "Renda fixa only.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) FixedProduct product,
	@Schema(description = "Renda fixa only: required there.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) @Valid TermsRequest terms,
	@Schema(description = "Must be a BUY: it starts with the amount invested.")
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Valid InvestmentMoveRequest first) {
}
