package com.yelvo.plannu.ledger.internal.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Filters of the transactions list. Empty lists mean "no filter on that".
 */
public record TransactionFilter(LocalDate start, LocalDate end, List<UUID> accountIds, List<UUID> cardIds,
		List<EntryKind> kinds, List<UUID> categoryIds, List<UUID> tagIds, String search) {

	boolean hasOrigin() {
		return !accountIds.isEmpty() || !cardIds.isEmpty();
	}

	/** The list reads as a bank statement when it is filtered by accounts alone. */
	public boolean isStatement() {
		return !accountIds.isEmpty() && cardIds.isEmpty();
	}

	/** The account whose statement is on screen: set when the origin filter holds exactly one account and no card. */
	public UUID accountInView() {
		return accountIds.size() == 1 && cardIds.isEmpty() ? accountIds.get(0) : null;
	}

}
