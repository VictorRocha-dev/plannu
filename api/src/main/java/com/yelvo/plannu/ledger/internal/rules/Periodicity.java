package com.yelvo.plannu.ledger.internal.rules;

import java.time.LocalDate;

/**
 * How often a recurring transaction (installments, fixed expenses) repeats. Port of web/src/domain/schedule.ts.
 */
public enum Periodicity {

	DAILY(0, 1),
	WEEKLY(0, 7),
	BIWEEKLY(0, 15),
	MONTHLY(1, 0),
	BIMONTHLY(2, 0),
	QUARTERLY(3, 0),
	SEMIANNUAL(6, 0),
	YEARLY(12, 0);

	private final int monthStep;
	private final int dayStep;

	Periodicity(int monthStep, int dayStep) {
		this.monthStep = monthStep;
		this.dayStep = dayStep;
	}

	/** Date of occurrence {@code index} (0 = the first) of a series starting at {@code start}. Months keep the day, clamped. */
	public LocalDate occurrenceDate(LocalDate start, int index) {
		if (monthStep > 0) {
			return start.plusMonths((long) monthStep * index);
		}
		return start.plusDays((long) dayStep * index);
	}

	/** How many occurrences of a fixed (endless) series are written ahead: about five years. */
	public int fixedHorizon() {
		if (monthStep > 0) {
			return (int) Math.ceil(60.0 / monthStep);
		}
		return (int) Math.ceil(5 * 365.0 / dayStep);
	}

}
