package com.yelvo.plannu.reports.internal.rules;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Set;

/**
 * The small rules of "Comparar meses": port of comparableDay, averageDivisor and compared of
 * web/src/domain/report-insights.ts.
 */
public final class Comparisons {

	/** How many months before the chosen one the average looks at. */
	public static final int AVERAGE_MONTHS = 6;

	public record Compared(long now, long before, long diff, Double change) {
	}

	private Comparisons() {
	}

	/**
	 * The day both sides stop at: today's day while {@code month} is the current month and not at its last day;
	 * otherwise null.
	 */
	public static Integer comparableDay(YearMonth month, LocalDate today) {
		int day = today.getDayOfMonth();
		return month.equals(YearMonth.from(today)) && day < month.lengthOfMonth() ? day : null;
	}

	/**
	 * Months in the mean: from the first one with any expense or income, so a short history is not diluted. Only the
	 * months of the window count ({@code monthsWithRows}); the month right before the chosen one starts a mean of one.
	 */
	public static int averageDivisor(Set<YearMonth> monthsWithRows, YearMonth month) {
		for (int n = AVERAGE_MONTHS; n > 1; n--) {
			if (monthsWithRows.contains(month.minusMonths(n))) {
				return n;
			}
		}
		return 1;
	}

	/** The mean of a total over {@code divisor} months, rounded like the web (half up). */
	public static long mean(long total, int divisor) {
		return Math.round((double) total / divisor);
	}

	/** {@code change} is diff over before; null when there was nothing (or a negative sum) to compare with. */
	public static Compared compared(long now, long before) {
		return new Compared(now, before, now - before, before > 0 ? (double) (now - before) / before : null);
	}

}
