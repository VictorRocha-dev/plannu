package com.yelvo.plannu.market;

/**
 * A price in a history.
 *
 * @param date a day, or an ISO moment on the intraday ranges
 */
public record PricePoint(String date, double price) {
}
