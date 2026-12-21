package com.yelvo.plannu.ledger.internal.rules;

/**
 * The days of a card's billing cycle (1 to 31).
 */
public record CardCycle(int closingDay, int dueDay) {
}
