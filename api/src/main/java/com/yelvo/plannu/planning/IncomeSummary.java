package com.yelvo.plannu.planning;

/**
 * What came in over a period.
 *
 * @param cents the sum
 * @param months how many different months had income
 */
public record IncomeSummary(long cents, int months) {
}
