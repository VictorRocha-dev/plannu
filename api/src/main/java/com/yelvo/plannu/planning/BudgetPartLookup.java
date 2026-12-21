package com.yelvo.plannu.planning;

import java.util.Optional;
import java.util.UUID;

/**
 * Looks up the parts of the budget of the current workspace for other modules (the ledger places expenses in them).
 */
public interface BudgetPartLookup {

	Optional<BudgetPartRef> find(UUID id);

	/** Whether the workspace has a budget (it always has at least one part). */
	boolean hasBudget();

}
