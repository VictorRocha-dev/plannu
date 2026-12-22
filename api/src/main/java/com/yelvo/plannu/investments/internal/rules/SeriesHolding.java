package com.yelvo.plannu.investments.internal.rules;

import java.util.List;

/**
 * One investment as the series of the portfolio takes it.
 *
 * @param key identifies it among the prices
 * @param moves in the order they happened, with the cost of each sell fixed
 */
public record SeriesHolding(String key, AssetClass assetClass, FixedTerms terms, List<Move> moves) {
}
