package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.rules.Installments;
import com.yelvo.plannu.ledger.internal.rules.Periodicity;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Repetition of a transaction. FIXED writes about five years ahead; INSTALLMENT writes `count` rows.")
public record RepeatRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) RepeatMode mode,
	@Schema(description = "Required for FIXED and INSTALLMENT.") Periodicity periodicity,
	@Schema(description = "INSTALLMENT only: number of installments, 2 to 480.")
	@Min(value = 2, message = "Parcelas entre 2 e 480.") @Max(value = 480, message = "Parcelas entre 2 e 480.") Integer count,
	@Schema(description = "INSTALLMENT only: whether amountCents is the TOTAL of the purchase (default) or EACH installment.")
	Installments.Value value) {

	public static RepeatRequest none() {
		return new RepeatRequest(RepeatMode.NONE, null, null, null);
	}

}
