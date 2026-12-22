package com.yelvo.plannu.investments.internal.rules;

/**
 * What an investment is. The quoted classes have a price on the market (quantity times price); fixed income and funds
 * are followed by their value.
 */
public enum AssetClass {
	FIXED, STOCK, FII, ETF, BDR, CRYPTO, FUND;

	/** Classes with a price on the market. */
	public boolean quoted() {
		return this != FIXED && this != FUND;
	}

}
