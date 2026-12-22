package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.ledger.internal.entities.StatementSource;
import com.yelvo.plannu.ledger.internal.rules.StatementMatch;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Schema(description = "The rows of a previewed statement the person kept. All or nothing.")
public record StatementCommitRequest(
	@Schema(description = "The account or the card, exactly one.", nullable = true) UUID accountId, @Schema(nullable = true) UUID cardId,
	@NotNull(message = "Origem do arquivo inválida.") StatementSource source,
	@NotNull(message = ValidationMessages.INVALID_INPUT) @Size(max = 300, message = ValidationMessages.INVALID_INPUT) String fileName,
	@Schema(description = "Card only: the bill of every row (YYYY-MM); null follows the date of each purchase.", nullable = true)
	@Pattern(regexp = "^[0-9]{4}-(0[1-9]|1[0-2])$", message = "Fatura inválida.") String invoiceMonth,
	@NotNull(message = "Escolha ao menos um lançamento.") @Size(min = 1, max = 5000, message = "No máximo 5.000 lançamentos por importação.")
	List<@NotNull(message = ValidationMessages.INVALID_INPUT) @Valid Row> rows,
	@Schema(description = "CSV only: kept as the columns of this account or card for the next file.", nullable = true)
	@Valid CsvMappingRequest mapping) {

	@Schema(name = "StatementCommitRow")
	public record Row(
		@NotNull(message = "Identificação inválida.") @Pattern(regexp = "^[fh]:.{1,200}$", message = "Identificação inválida.") String importKey,
		@NotNull(message = "Data inválida.") LocalDate date,
		@NotNull(message = "Informe uma descrição.") @Size(max = 500, message = ValidationMessages.INVALID_INPUT) String description,
		@Schema(description = "Signed: expenses negative. Not zero.") @NotNull(message = "Valor inválido.")
		@Min(value = -100_000_000_000L, message = "Valor inválido.") @Max(value = 100_000_000_000L, message = "Valor inválido.") Long amountCents,
		@Schema(nullable = true) UUID categoryId,
		@Schema(description = "Set when the person deliberately kept a row the preview marked as a duplicate: the reason the preview gave. "
			+ "Such a row is imported again; without it a row whose key is already on the account counts as already imported.", nullable = true)
		StatementMatch.Reason keptDuplicate) {
	}

}
