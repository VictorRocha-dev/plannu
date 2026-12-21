package com.yelvo.plannu.accounts.internal.dto;

import com.yelvo.plannu.accounts.internal.entities.AccountKind;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "An account to create or to replace.")
public record AccountRequest(
	@NotBlank(message = "Informe o nome da conta.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Size(max = 120, message = ValidationMessages.INVALID_INPUT) String institution,
	@Schema(description = "Defaults to CHECKING when omitted.") AccountKind kind,
	@Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
	@Schema(description = "Whether the account counts in the overall balance. Defaults to true when omitted.")
	Boolean includeInTotal,
	@Schema(description = "Opening balance in cents, only on create (ignored on update): posted as a \"Saldo inicial\" "
		+ "adjustment dated today.")
	@Min(value = -10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT)
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long initialBalanceCents) {
}
