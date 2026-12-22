package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "A paper or coin to follow. Following one already followed answers the existing favorite.")
public record FavoriteRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) QuotedClass assetClass,
		@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 40, message = ValidationMessages.INVALID_INPUT) String symbol,
		@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 300, message = ValidationMessages.INVALID_INPUT) String name) {
}
