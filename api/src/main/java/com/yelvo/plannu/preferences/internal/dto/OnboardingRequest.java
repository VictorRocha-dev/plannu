package com.yelvo.plannu.preferences.internal.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Where the workspace stands with the first-use guide.")
public record OnboardingRequest(
	@Schema(description = "PENDING (not started), DISMISSED (left for later) or DONE (finished).")
	@NotNull(message = "Estado inválido.") OnboardingStatus status) {
}
