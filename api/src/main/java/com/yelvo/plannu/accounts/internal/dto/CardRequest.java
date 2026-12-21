package com.yelvo.plannu.accounts.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

@Schema(description = "A credit card to create or to replace.")
public record CardRequest(
	@NotBlank(message = "Informe o nome do cartão.") @Size(max = 200, message = ValidationMessages.INVALID_INPUT) String name,
	@Size(max = 120, message = ValidationMessages.INVALID_INPUT) String institution,
	@Size(max = 32, message = ValidationMessages.INVALID_INPUT) String color,
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT)
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long limitCents,
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = 1, message = CardRequest.DAYS) @Max(value = 31, message = CardRequest.DAYS) Integer closingDay,
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = 1, message = CardRequest.DAYS) @Max(value = 31, message = CardRequest.DAYS) Integer dueDay,
	@Schema(description = "Account that pays the invoice; must be in the same workspace.", nullable = true)
	UUID paymentAccountId) {

	static final String DAYS = "Dias de fechamento e vencimento entre 1 e 31.";

}
