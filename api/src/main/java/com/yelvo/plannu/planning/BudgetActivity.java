package com.yelvo.plannu.planning;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * What the planning module needs to know about the transactions to show the budget. The ledger module implements
 * it: planning declares the need and does not depend on ledger (Dependency Inversion), which depends on planning
 * to place expenses in the parts, so the modules stay acyclic.
 */
public interface BudgetActivity {

	/**
	 * Expenses between two dates (both included), grouped by place. Bill payments, transfers, adjustments and the
	 * moves of the reserve are not spending.
	 */
	List<SpendingEntry> spending(LocalDate from, LocalDate to);

	/** What went into the reserve between two dates: paid deposits from outside its accounts. */
	long saved(LocalDate from, LocalDate to);

	/** Paid income (not a refund on a card, not a deposit in the reserve) between two dates. */
	IncomeSummary income(LocalDate from, LocalDate to);

	/** The place of the newest placed expense of each category. */
	Map<UUID, BudgetPlace> lastPlaces();

	/** Leaves in no part the expenses of a part that goes away. */
	void clearPart(UUID partId);

	/** Leaves in no part every expense. */
	void clearAll();

}
