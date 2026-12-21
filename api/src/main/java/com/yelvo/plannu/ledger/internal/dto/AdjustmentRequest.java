package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "\"Ajuste de saldo\": posts the difference between the informed balance and the current one.")
public record AdjustmentRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) UUID accountId,
	@Schema(description = "The balance the account should have, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT)
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long targetCents,
	@NotNull(message = "Data inválida.") LocalDate date,
	@Schema(description = "Defaults to \"Ajuste de saldo\".")
	@Size(max = 500, message = ValidationMessages.INVALID_INPUT) String description) {
}
