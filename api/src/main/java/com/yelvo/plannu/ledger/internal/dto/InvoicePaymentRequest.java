package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.UUID;

public record InvoicePaymentRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) UUID accountId,
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = 1, message = "Informe o valor pago.")
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long amountCents,
	@NotNull(message = "Data inválida.") LocalDate date) {
}
