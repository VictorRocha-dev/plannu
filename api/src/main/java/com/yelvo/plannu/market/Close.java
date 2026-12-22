package com.yelvo.plannu.market;

import java.time.LocalDate;

/**
 * The close of an asset on a day, or on the last trading day before it.
 */
public record Close(LocalDate date, double price) {
}
