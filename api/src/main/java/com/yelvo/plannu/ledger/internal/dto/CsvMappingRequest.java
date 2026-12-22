package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.rules.StatementCsv;
import com.yelvo.plannu.ledger.internal.rules.StatementText;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

@Schema(description = "Where each piece of a CSV statement is. Columns are 0-based. Kept for the next file of the same "
	+ "account or card.")
public record CsvMappingRequest(@NotNull(message = "Separador inválido.") StatementCsv.Delimiter delimiter,
		@Schema(description = "Lines before the table (bank title, period, account number).")
		@Min(value = 0, message = "Linhas a ignorar inválidas.") @Max(value = 100, message = "Linhas a ignorar inválidas.") int skip,
		@Schema(description = "The first line of the table holds the column names.") boolean header,
		@Min(value = 0, message = "Escolha a coluna da data.") @Max(value = 1000, message = "Escolha a coluna da data.") int date,
		@Min(value = 0, message = "Escolha a coluna da descrição.") @Max(value = 1000, message = "Escolha a coluna da descrição.") int description,
		@NotNull(message = "Escolha como o valor aparece.") StatementCsv.AmountMode amountMode,
		@Schema(description = "SINGLE: the signed amount column.", nullable = true) Integer amount,
		@Schema(description = "SPLIT: the debit column.", nullable = true) Integer debit,
		@Schema(description = "SPLIT: the credit column.", nullable = true) Integer credit,
		@NotNull(message = "Formato de data inválido.") StatementText.DateFormat dateFormat,
		@NotNull(message = ValidationMessages.INVALID_INPUT) StatementText.Decimal decimal,
		@Schema(description = "Cards that list purchases as positive amounts.") boolean invert) {

	public StatementCsv.Mapping toMapping() {
		return new StatementCsv.Mapping(delimiter, skip, header, date, description, amountMode, amount, debit, credit, dateFormat,
			decimal, invert);
	}

	public static CsvMappingRequest from(StatementCsv.Mapping m) {
		return new CsvMappingRequest(m.delimiter(), m.skip(), m.header(), m.date(), m.description(), m.amountMode(), m.amount(),
			m.debit(), m.credit(), m.dateFormat(), m.decimal(), m.invert());
	}

}
