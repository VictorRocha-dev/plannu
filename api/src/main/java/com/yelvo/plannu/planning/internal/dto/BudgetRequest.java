package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

@Schema(description = "The budget as the user edits it: the amount to organize and its parts, in order. "
	+ "The whole plan is replaced; parts with an id are kept, parts without one are created and the ones left out "
	+ "are deleted (their expenses stay, in no part).")
public record BudgetRequest(
	@Schema(description = "What the user wants to organize in a month, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long totalCents,
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 30, message = ValidationMessages.INVALID_INPUT)
	List<@NotNull(message = ValidationMessages.INVALID_INPUT) @Valid PartRequest> parts) {

	public record PartRequest(
		@Schema(description = "Null creates a new part.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) UUID id,
		@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
		@Schema(description = "Key of the icon set of the apps.")
		@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 40, message = ValidationMessages.INVALID_INPUT) String icon,
		@Schema(description = "Hex without \"#\", one of the colors of the budget.")
		@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
		@NotNull(message = ValidationMessages.INVALID_INPUT) PartKind kind,
		@NotNull(message = ValidationMessages.INVALID_INPUT)
		@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
		@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long amountCents) {
	}

}
