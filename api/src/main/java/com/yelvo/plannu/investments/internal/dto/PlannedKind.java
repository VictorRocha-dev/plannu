package com.yelvo.plannu.investments.internal.dto;

/**
 * What a planned move does to the investment. ADJUST changes quantities (split, bonus) and is not saved as a move.
 */
public enum PlannedKind {
	BUY, ADJUST, SELL, DIVIDEND
}
