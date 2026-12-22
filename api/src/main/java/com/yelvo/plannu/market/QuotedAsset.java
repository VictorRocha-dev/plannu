package com.yelvo.plannu.market;

/**
 * A paper or a coin, as the providers take it: the class and the code ("PETR4", "BTC").
 */
public record QuotedAsset(QuotedClass assetClass, String symbol) {

	/** The key the quote of this asset is stored under: B3 papers share a namespace, coins have their own. */
	public String quoteKey() {
		return "quote:" + (assetClass == QuotedClass.CRYPTO ? "crypto" : "b3") + ":" + symbol;
	}

}
