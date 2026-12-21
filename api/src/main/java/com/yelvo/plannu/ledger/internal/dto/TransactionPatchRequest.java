package com.yelvo.plannu.ledger.internal.dto;

import com.yelvo.plannu.shared.web.ProblemException;
import com.yelvo.plannu.shared.web.ValidationMessages;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

/**
 * Partial change. A field that is absent stays as it is; for categoryId, toAccountId and notes an explicit null
 * clears the value. A Java null cannot tell the two apart, so these three keep the JSON node: null is absent,
 * a NullNode is an explicit null.
 */
@Schema(description = "Partial change: absent fields stay as they are; null clears categoryId, toAccountId, notes and budget. "
	+ "Send accountId or cardId to move the transaction to another origin.")
public record TransactionPatchRequest(
	@Size(max = 500, message = ValidationMessages.INVALID_INPUT) String description,
	@Schema(description = "Positive, per occurrence; the sign comes from the type of the transaction.")
	@Min(value = 1, message = "Informe um valor maior que zero.")
	@Max(value = 10_000_000_000_000L, message = ValidationMessages.INVALID_INPUT) Long amountCents,
	@Schema(description = "Moves only the chosen occurrence, never the rest of its scope.") LocalDate date,
	Boolean paid,
	UUID accountId,
	UUID cardId,
	@Schema(nullable = true, type = "string", format = "uuid") JsonNode toAccountId,
	@Schema(nullable = true, type = "string", format = "uuid") JsonNode categoryId,
	@Schema(nullable = true, type = "string", maxLength = 5000) JsonNode notes,
	@Schema(description = "Expenses only (ignored for the other types): \"free\", the id of a budget part, or null for "
		+ "no part.", nullable = true, type = "string") JsonNode budget,
	@Size(max = 200, message = ValidationMessages.INVALID_INPUT) List<UUID> tagIds,
	@Size(max = 50, message = ValidationMessages.INVALID_INPUT) List<@Size(max = 60, message = ValidationMessages.INVALID_INPUT) String> newTags,
	@Schema(description = "Card only: the invoice (YYYY-MM) of the chosen occurrence.", example = "2027-01")
	@Pattern(regexp = "^[0-9]{4}-(0[1-9]|1[0-2])$", message = "Fatura inválida.") String invoiceMonth) {

	/** The UUID of a nullable field: null when the JSON said null. Must only be called for a present field. */
	public static UUID uuid(JsonNode node, String field) {
		if (node.isNull()) {
			return null;
		}
		try {
			return UUID.fromString(node.asString());
		}
		catch (IllegalArgumentException e) {
			throw ProblemException.invalid(field, ValidationMessages.INVALID_INPUT);
		}
	}

	/** The text of the notes field: null when the JSON said null. */
	public static String text(JsonNode node, String field) {
		if (node.isNull()) {
			return null;
		}
		if (!node.isString() || node.asString().length() > 5000) {
			throw ProblemException.invalid(field, ValidationMessages.INVALID_INPUT);
		}
		return node.asString();
	}

	/** The text of the budget field: null when the JSON said null. */
	public static String place(JsonNode node) {
		if (node.isNull()) {
			return null;
		}
		if (!node.isString()) {
			throw ProblemException.invalid("budget", ValidationMessages.INVALID_INPUT);
		}
		return node.asString();
	}

	public boolean hasOrigin() {
		return accountId != null || cardId != null;
	}

}
