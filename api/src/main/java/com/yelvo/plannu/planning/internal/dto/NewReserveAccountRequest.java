package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "An account opened together with the reserve, out of the Saldo Geral.")
public record NewReserveAccountRequest(
	@NotBlank(message = "Informe o nome da conta.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED) @Size(max = 120, message = ValidationMessages.INVALID_INPUT) String institution,
	@Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED) @Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
	@Schema(description = "What is already saved there, in cents.")
	@NotNull(message = "Informe quanto você já tem guardado.")
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long balanceCents) {
}
