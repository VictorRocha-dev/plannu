package com.yelvo.plannu.ledger.internal;

/**
 * Rows touched by an edit or a removal: the row alone, it and the next ones of its series, or the whole series.
 */
enum Scope {
	ONE, FUTURE, ALL
}
