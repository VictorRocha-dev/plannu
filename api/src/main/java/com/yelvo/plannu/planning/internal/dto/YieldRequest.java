package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

@Schema(description = "The yield to add to a reserve account.")
public record YieldRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) UUID accountId,
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long amountCents) {
}
