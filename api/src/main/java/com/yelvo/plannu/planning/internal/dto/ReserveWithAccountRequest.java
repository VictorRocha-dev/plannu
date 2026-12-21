package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

@Schema(description = "The reserve plus an account of its own, created here and linked next to the ones in the plan.")
public record ReserveWithAccountRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Valid ReserveRequest reserve,
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Valid NewReserveAccountRequest account) {
}
