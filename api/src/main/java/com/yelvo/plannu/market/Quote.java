package com.yelvo.plannu.market;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * The last price of an asset.
 *
 * @param price in reais
 * @param previous price of the day before, in reais
 * @param at when the market gave it, ISO date and time
 */
public record Quote(double price, @Schema(nullable = true) Double previous, String at) {
}
