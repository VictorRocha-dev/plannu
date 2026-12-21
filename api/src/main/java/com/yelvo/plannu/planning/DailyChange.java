package com.yelvo.plannu.planning;

import java.time.LocalDate;

/**
 * What the paid transactions changed in a set of accounts on one day; a move between two of them cancels out.
 */
public record DailyChange(LocalDate date, long cents) {
}
