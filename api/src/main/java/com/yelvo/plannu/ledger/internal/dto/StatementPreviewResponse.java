package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.entities.StatementSource;
import com.yelvo.plannu.ledger.internal.rules.OfxParser;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch;
import com.yelvo.plannu.ledger.internal.rules.StatementText;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "What a statement file says, row by row: what is new, what the app already has and the category it "
	+ "would give. Nothing is saved.")
public record StatementPreviewResponse(StatementSource source, String fileName, StatementText.Encoding encoding,
		@Schema(description = "What the OFX says it is; null for CSV.", nullable = true) OfxParser.Kind statementKind,
		List<String> warnings, List<Row> rows, @Schema(description = "Balance, empty and total lines left out.") int skipped,
		@Schema(description = "Lines that could not be read (the first 50).") List<Invalid> invalid,
		@Schema(description = "Card only: the bill the rows go to.", nullable = true) Invoice invoice) {

	@Schema(name = "StatementPreviewRow")
	public record Row(@Schema(description = "Position in the file, 1-based.") int line, LocalDate date, String description,
			@Schema(description = "Signed: expenses negative.") long amountCents,
			@Schema(description = "Same file twice gives the same keys.") String importKey,
			@Schema(nullable = true) Installment installment,
			@Schema(description = "A payment of the bill, which the app records from the account.") boolean cardPayment,
			@Schema(nullable = true) Duplicate duplicate, @Schema(nullable = true) UUID categoryId) {
	}

	public record Installment(int number, int total) {
	}

	public record Duplicate(StatementMatch.Reason reason, UUID transactionId) {
	}

	public record Invalid(int line, String reason) {
	}

	public record Invoice(@Schema(description = "YYYY-MM; null means by the date of each purchase.", nullable = true) String suggested,
			List<String> months) {
	}

}
