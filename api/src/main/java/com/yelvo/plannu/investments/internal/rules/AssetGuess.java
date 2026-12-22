package com.yelvo.plannu.investments.internal.rules;

/**
 * The asset a product of a file stands for.
 *
 * @param key groups the rows of one asset: the code, or the product of renda fixa
 * @param sure from the market list, or a sure guess (Tesouro, BDR)
 * @param note something the person should check after the import
 */
public record AssetGuess(String key, AssetClass assetClass, String symbol, String name, FixedProduct product,
		FixedTerms terms, boolean sure, String note) {
}
