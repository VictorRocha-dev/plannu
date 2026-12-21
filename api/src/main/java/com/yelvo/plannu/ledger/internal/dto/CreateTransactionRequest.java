package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "A transaction to create, with its installments or fixed occurrences. "
	+ "The origin is accountId or cardId (exactly one); a transfer leaves an account and needs toAccountId.")
public record CreateTransactionRequest(
	@NotNull(message = ValidationMessages.INVALID_INPUT) EntryKind kind,
	@NotBlank(message = "Informe uma descrição.") @Size(max = 500, message = ValidationMessages.INVALID_INPUT) String description,
	@Schema(description = "Always positive, in cents; the sign comes from kind. For installments, repeat.value says what it is.")
	@NotNull(message = ValidationMessages.INVALID_INPUT)
	@Min(value = 1, message = "Informe um valor maior que zero.")
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long amountCents,
	@NotNull(message = "Data inválida.") LocalDate date,
	@NotNull(message = ValidationMessages.INVALID_INPUT) Boolean paid,
	@Schema(nullable = true) UUID accountId,
	@Schema(nullable = true) UUID cardId,
	@Schema(description = "Transfers only.", nullable = true) UUID toAccountId,
	@Schema(nullable = true) UUID categoryId,
	@Schema(description = "Expenses only (ignored for the other kinds): where it counts in the budget, \"free\" or the id "
		+ "of a part. In a series, every occurrence. Null = in no part.", nullable = true)
	String budget,
	@Size(max = 5000, message = ValidationMessages.INVALID_INPUT) String notes,
	@Size(max = 200, message = ValidationMessages.INVALID_INPUT) List<UUID> tagIds,
	@Schema(description = "Tags typed in the form: an existing one (any case) is reused, the others are created.")
	@Size(max = 50, message = ValidationMessages.INVALID_INPUT)
	List<@Size(max = 60, message = ValidationMessages.INVALID_INPUT) String> newTags,
	@Schema(description = "Card only: invoice (YYYY-MM) of the first occurrence, when it is not the one of the date.",
		example = "2027-01")
	@Pattern(regexp = "^[0-9]{4}-(0[1-9]|1[0-2])$", message = "Fatura inválida.") String invoiceMonth,
	@Valid RepeatRequest repeat) {
}
