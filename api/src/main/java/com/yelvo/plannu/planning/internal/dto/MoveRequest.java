package com.yelvo.plannu.planning.internal.dto;

import com.yelvo.plannu.planning.WithdrawReason;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "Money into the reserve or out of it: a transfer, or an income or expense when the other side is "
	+ "not an account of the app.")
public record MoveRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) MoveKind kind,
	@Schema(description = "Positive, in cents.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = -Cents.MAX, message = ValidationMessages.INVALID_INPUT)
	@Max(value = Cents.MAX, message = ValidationMessages.INVALID_INPUT) Long amountCents,
	@Schema(description = "A reserve account.") @NotNull(message = ValidationMessages.INVALID_INPUT) UUID accountId,
	@Schema(description = "Where it comes from or goes to; null = outside the app's accounts.", nullable = true)
	UUID otherAccountId,
	@Schema(description = "Up to today.") @NotNull(message = "Informe uma data válida.") LocalDate date,
	@Schema(description = "Withdrawals only.", nullable = true) WithdrawReason reason,
	@Size(max = 5000, message = ValidationMessages.INVALID_INPUT) String notes) {
}
