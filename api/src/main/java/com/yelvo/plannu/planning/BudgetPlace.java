package com.yelvo.plannu.planning;

import java.util.UUID;

/**
 * Where an expense counts in the budget: a part of it, or "Livre" (what no part takes). An expense in no part has
 * no place at all (null where a place is optional).
 */
public record BudgetPlace(boolean free, UUID partId) {

	public static final BudgetPlace FREE = new BudgetPlace(true, null);

	private static final String FREE_TEXT = "free";

	public static BudgetPlace part(UUID id) {
		return new BudgetPlace(false, id);
	}

	/**
	 * The text of the API: "free" or the id of a part.
	 *
	 * @throws IllegalArgumentException for anything else
	 */
	public static BudgetPlace parse(String text) {
		return FREE_TEXT.equals(text) ? FREE : part(UUID.fromString(text));
	}

	public String text() {
		return free ? FREE_TEXT : partId.toString();
	}

}
