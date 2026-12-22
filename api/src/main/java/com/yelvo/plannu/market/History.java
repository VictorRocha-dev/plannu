package com.yelvo.plannu.market;

import java.util.List;

/**
 * The prices of an asset over a range, and what it paid.
 *
 * @param points oldest first
 * @param dividends newest first
 */
public record History(List<PricePoint> points, List<Dividend> dividends) {
}
