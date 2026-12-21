package com.yelvo.plannu.preferences.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "The display preferences of the workspace; both fields are replaced.")
public record PreferencesRequest(
	@Schema(description = "Order of the days in the transactions list.")
	@NotNull(message = "Ordenação inválida.") ListOrder transactionsOrder,
	@Schema(description = "Shows the balance at the end of each day in the transactions list.")
	@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean dailyBalance) {
}
