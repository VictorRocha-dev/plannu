package com.yelvo.plannu.planning;

/**
 * The spending of a month in one place of the budget.
 *
 * @param place null for the spending in no part
 * @param cents positive, pending included
 * @param pendingCents the share of {@code cents} still to be paid
 */
public record SpendingEntry(BudgetPlace place, long cents, long pendingCents) {
}
