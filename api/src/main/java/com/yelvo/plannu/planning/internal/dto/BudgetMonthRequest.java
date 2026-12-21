package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;
import java.util.UUID;

@Schema(description = "Values for one month only. A part left out of amounts keeps the amount of the plan.")
public record BudgetMonthRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long totalCents,
	@Schema(description = "Limit of each part in the month, in cents, by part id.")
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 30, message = ValidationMessages.INVALID_INPUT)
	Map<UUID, @NotNull(message = ValidationMessages.INVALID_INPUT) @Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
		@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long> amounts) {
}
