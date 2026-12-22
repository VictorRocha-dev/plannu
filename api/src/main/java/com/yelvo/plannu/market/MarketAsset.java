package com.yelvo.plannu.market;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * One line of the market list.
 *
 * @param price last price in reais, when the list has it
 * @param change change of the day as a fraction (-0.006 = -0,6%), when the list has it
 * @param sector kind of business, in Portuguese, when the list has it
 */
public record MarketAsset(@Schema(example = "PETR4") String symbol, String name, QuotedClass assetClass,
		@Schema(nullable = true) Double price, @Schema(nullable = true) Double change,
		@Schema(nullable = true) String sector) {
}
