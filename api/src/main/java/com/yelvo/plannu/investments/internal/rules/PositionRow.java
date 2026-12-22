package com.yelvo.plannu.investments.internal.rules;

/**
 * A line of the Posição file: how much the B3 says is held.
 */
public record PositionRow(int line, String product, String institution, double quantity) {
}
