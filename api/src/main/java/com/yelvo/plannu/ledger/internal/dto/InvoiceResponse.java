package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.rules.Invoices;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.UUID;

@Schema(description = "A card invoice, named by the month it is due. A partially paid (or overpaid) invoice carries "
	+ "the difference into the next one.")
public record InvoiceResponse(UUID cardId, @Schema(example = "2027-01") String month,
		@Schema(description = "Includes carriedCents; purchases are negative.") long totalCents,
		@Schema(description = "Balance carried from the previous invoice (negative = still owed, positive = credit).")
		long carriedCents,
		@Schema(description = "Paid, plus any remainder moved to the next invoice (movedCents).") long paidCents,
		@Schema(description = "Unpaid remainder passed on to the next invoice (negative = overpayment credit passed on).")
		long movedCents,
		LocalDate closingDate, LocalDate dueDate, Invoices.Status status) {
}
