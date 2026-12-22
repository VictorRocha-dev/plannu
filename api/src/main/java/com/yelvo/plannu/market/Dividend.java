package com.yelvo.plannu.market;

import java.time.LocalDate;

/**
 * What one share or quota paid.
 */
public record Dividend(LocalDate date, double amount) {
}
