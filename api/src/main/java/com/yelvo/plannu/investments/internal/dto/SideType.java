package com.yelvo.plannu.investments.internal.dto;

/**
 * The other side of the money of a move: a transfer with an account, money that stays in the investment account, or money
 * invested before Plannu.
 */
public enum SideType {
	ACCOUNT, HERE, BEFORE
}
