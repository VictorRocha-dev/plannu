package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.entities.TransactionType;
import com.yelvo.plannu.ledger.internal.rules.Periodicity;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "A transaction. Money is signed cents: expenses and invoice payments are negative.")
public record TransactionResponse(UUID id, TransactionType type, String description, long amountCents, LocalDate date,
		LocalDate purchaseDate, boolean paid, @Schema(nullable = true) UUID accountId,
		@Schema(nullable = true) UUID toAccountId, @Schema(nullable = true) UUID cardId,
		@Schema(description = "YYYY-MM of the invoice the item is due on.", nullable = true) String invoiceMonth,
		@Schema(nullable = true) UUID categoryId, @Schema(nullable = true) String notes,
		@Schema(nullable = true) UUID seriesId, @Schema(nullable = true) SeriesKind seriesKind,
		@Schema(nullable = true) Periodicity periodicity, @Schema(nullable = true) Integer installmentNumber,
		@Schema(nullable = true) Integer installmentTotal, List<UUID> tagIds, long attachmentCount,
		@Schema(description = "Expenses only: where it counts in the budget, \"free\" or the id of a part.", nullable = true)
		String budget) {
}
