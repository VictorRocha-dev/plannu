package com.yelvo.plannu.investments.internal.services;

import com.yelvo.plannu.investments.internal.rules.AssetClass;
import com.yelvo.plannu.investments.internal.rules.FixedProduct;
import com.yelvo.plannu.investments.internal.rules.FixedTerms;
import java.util.UUID;

/**
 * An investment to create.
 *
 * @param symbol quoted classes only
 * @param product renda fixa only
 */
public record InvestmentInput(UUID accountId, AssetClass assetClass, String name, String symbol, FixedProduct product,
		FixedTerms terms) {
}
