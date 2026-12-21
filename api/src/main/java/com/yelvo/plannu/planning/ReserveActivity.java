package com.yelvo.plannu.planning;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * What the planning module needs from the transactions to run the emergency reserve. The ledger module implements
 * it (see {@link BudgetActivity} for why it points this way). Only paid transactions count.
 */
public interface ReserveActivity {

	/** The balance the accounts together had at the end of {@code date}. */
	long balanceThrough(Collection<UUID> accountIds, LocalDate date);

	/** What changed in the accounts together on each day after {@code after} up to {@code through} (both included). */
	List<DailyChange> changes(Collection<UUID> accountIds, LocalDate after, LocalDate through);

	/** What changed in the accounts together on each day that had any change, oldest first. */
	List<DailyChange> allChanges(Collection<UUID> accountIds);

	/** The newest money in and out of the accounts, newest first, with the balance after each one. */
	List<ReserveMovementRow> movements(Collection<UUID> accountIds, int limit);

	/** Posts a deposit or a withdrawal as a paid transaction. Answers its id. */
	UUID post(ReserveMove move);

	/** Adds the yield to an account as a balance adjustment: the account grows and the income of the month does not. */
	void postYield(UUID accountId, long cents, LocalDate date);

}
