package com.yelvo.plannu.market;

/**
 * The classes of asset that have a price on the market: quantity times price. The others (fixed income, funds) are
 * followed by their value.
 */
public enum QuotedClass {
	STOCK, FII, ETF, BDR, CRYPTO
}
