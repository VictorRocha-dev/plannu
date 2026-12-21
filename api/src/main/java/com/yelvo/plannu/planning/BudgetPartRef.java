package com.yelvo.plannu.planning;

import java.util.UUID;

/**
 * A part of the budget as other modules see it.
 *
 * @param saving the part for saving, which also follows what goes into the reserve
 */
public record BudgetPartRef(UUID id, boolean saving) {
}
