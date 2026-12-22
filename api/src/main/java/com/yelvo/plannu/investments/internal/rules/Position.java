package com.yelvo.plannu.investments.internal.rules;

import java.util.Map;

/**
 * What an investment holds after its moves.
 *
 * @param quantity quoted classes; 0 for the others
 * @param costCents what the open part cost
 * @param valueCents followed classes: value on the day asked; null for the quoted ones, which need a price
 * @param realizedCents gain already taken by sells
 * @param closed nothing left
 * @param gains gain of each sell, by the index of its move in the list given
 */
public record Position(double quantity, long costCents, Long valueCents, long realizedCents, long dividendsCents,
		boolean closed, Map<Integer, Long> gains) {
}
