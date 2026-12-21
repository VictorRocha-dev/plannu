package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

@Schema(description = "An action on the selected transactions (\"Selecionar\" mode).")
public record BulkRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 5000, message = ValidationMessages.INVALID_INPUT)
	List<UUID> ids,
	@NotNull(message = ValidationMessages.INVALID_INPUT) Operation operation,
	@Schema(description = "SET_CATEGORY only: the new category; null removes it.", nullable = true) UUID categoryId,
	@Schema(description = "SET_BUDGET only: \"free\" or the id of a budget part; null takes the expenses out of the budget.",
		nullable = true) String budget) {

	public enum Operation {
		/** Account rows only: card items are paid through their invoice and are skipped. */
		PAID,
		UNPAID,
		DELETE,
		/** Expenses and incomes only. */
		SET_CATEGORY,
		/** Expenses only. */
		SET_BUDGET
	}

}
