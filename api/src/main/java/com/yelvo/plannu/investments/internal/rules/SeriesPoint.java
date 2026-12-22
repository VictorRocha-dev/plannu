package com.yelvo.plannu.investments.internal.rules;

/**
 * What the portfolio was worth at a moment.
 *
 * @param costCents what the open part had cost at that moment
 * @param flowCents money put in minus money taken out, up to that moment
 */
public record SeriesPoint(String at, long valueCents, long costCents, long flowCents) {
}
