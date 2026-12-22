package com.yelvo.plannu.market;

import java.time.LocalDate;

/**
 * One published rate: a day for CDI, Selic and savings; the first day of the month for the IPCA.
 */
public record Rate(LocalDate date, double value) {
}
