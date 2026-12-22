package com.yelvo.plannu.investments.internal.rules;

/**
 * Close of a quoted investment. {@code at} is a day, or a moment for the ranges of one day or one week.
 */
public record PricePoint(String at, double price) {
}
