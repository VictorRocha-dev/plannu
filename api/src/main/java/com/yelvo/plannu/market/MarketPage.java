package com.yelvo.plannu.market;

import java.util.List;

/**
 * A page of the market to scroll through.
 *
 * @param total how many assets match, over every page
 */
public record MarketPage(List<MarketAsset> assets, int total) {
}
