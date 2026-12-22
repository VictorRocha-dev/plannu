package com.yelvo.plannu.investments.internal.dto;

/**
 * LIVE: a recent price. OLD: the last one known. NONE: never had one, so it is shown by its cost.
 */
public enum PriceState {
	LIVE, OLD, NONE
}
