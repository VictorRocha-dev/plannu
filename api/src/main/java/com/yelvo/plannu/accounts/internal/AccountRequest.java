package com.yelvo.plannu.accounts.internal;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "An account to create or to replace.")
record AccountRequest(
	@NotBlank(message = "Informe o nome da conta.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Size(max = 120, message = ValidationMessages.INVALID_INPUT) String institution,
	@Schema(description = "Defaults to CHECKING when omitted.") AccountKind kind,
	@Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
	@Schema(description = "Whether the account counts in the overall balance. Defaults to true when omitted.")
	Boolean includeInTotal,
	// TODO(phase 3): on create, post an adjustment transaction "Saldo inicial" dated today for this amount.
	@Schema(description = "Opening balance in cents, only on create. Not applied yet: it needs transactions (phase 3).")
	@Min(value = -10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT)
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long initialBalanceCents) {
}
