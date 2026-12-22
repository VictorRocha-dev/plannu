package com.yelvo.plannu.billing;

/**
 * Why a person says they are canceling. Optional, and only ever read without the name of who said it.
 */
public enum CancelReason {
	TOO_EXPENSIVE,
	MISSING_SOMETHING,
	NOT_USING,
	DID_NOT_LIKE,
	SELF_HOSTING,
	OTHER
}
