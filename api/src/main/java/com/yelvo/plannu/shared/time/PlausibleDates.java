package com.yelvo.plannu.shared.time;

import java.time.LocalDate;

/**
 * The days a person can mean. A date the type accepts (up to the year 999999999) is not a date anyone types: past the
 * years of a ledger, an agenda or a report, it only makes the series built from it overflow the calendar or the database.
 */
public final class PlausibleDates {

	private static final LocalDate FIRST = LocalDate.of(1900, 1, 1);
	private static final LocalDate LAST = LocalDate.of(2200, 12, 31);

	private PlausibleDates() {
	}

	/** Whether the day is between 1900 and 2200. */
	public static boolean accepts(LocalDate date) {
		return date != null && !date.isBefore(FIRST) && !date.isAfter(LAST);
	}

}
