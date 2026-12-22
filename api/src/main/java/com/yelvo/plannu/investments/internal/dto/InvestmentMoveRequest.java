package com.yelvo.plannu.investments.internal.dto;

import com.yelvo.plannu.investments.internal.rules.MoveKind;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

@Schema(description = "A buy, a sell, a provento or the value of an investment informed by hand.")
public record InvestmentMoveRequest(@NotNull(message = ValidationMessages.INVALID_INPUT) MoveKind kind,
		@Schema(description = "Up to today, from 1995 on.") @NotNull(message = "Informe uma data válida.") LocalDate date,
		@Schema(description = "Quoted classes, on buys and sells.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED)
		@DecimalMin(value = "0", message = ValidationMessages.INVALID_INPUT)
		@DecimalMax(value = "1000000000000", message = ValidationMessages.INVALID_INPUT) Double quantity,
		@Schema(description = "Total, positive, in cents. On VALUE, what the investment is worth.")
		@NotNull(message = ValidationMessages.INVALID_INPUT)
		@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
		@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long amountCents,
		@Schema(description = "Sell everything that is left.", nullable = true, requiredMode = Schema.RequiredMode.NOT_REQUIRED) Boolean closes,
		@Schema(description = "Not used by VALUE.") @NotNull(message = ValidationMessages.INVALID_INPUT) @Valid MoneySide side) {
}
