package com.yelvo.plannu.shared.time;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Set;

/**
 * The Brazilian bank calendar: the days with CDI. Port of isBusinessDay of web/src/domain/reserve.ts, shared by the
 * emergency reserve and the investments.
 */
public final class BusinessDays {

	private static final Set<String> FIXED_HOLIDAYS = Set.of("01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25");

	/** Dia da Consciência Negra, a national holiday from 2024 on (Lei 14.759/2023). */
	private static final String BLACK_CONSCIOUSNESS = "11-20";
	private static final int BLACK_CONSCIOUSNESS_SINCE = 2024;

	/** The years the cumulative table covers; outside it {@link #count} walks the days. */
	private static final LocalDate TABLE_FROM = LocalDate.of(1990, 1, 1);
	private static final LocalDate TABLE_UNTIL = LocalDate.of(2101, 1, 1);
	/** {@code CUMULATIVE[i]} is the number of business days in [TABLE_FROM, TABLE_FROM + i). */
	private static final int[] CUMULATIVE = cumulative();

	private BusinessDays() {
	}

	private static int[] cumulative() {
		int days = (int) ChronoUnit.DAYS.between(TABLE_FROM, TABLE_UNTIL);
		int[] table = new int[days + 1];
		LocalDate day = TABLE_FROM;
		for (int i = 0; i < days; i++, day = day.plusDays(1)) {
			table[i + 1] = table[i] + (isBusinessDay(day) ? 1 : 0);
		}
		return table;
	}

	private static boolean inTable(LocalDate date) {
		return !date.isBefore(TABLE_FROM) && !date.isAfter(TABLE_UNTIL);
	}

	/**
	 * Business days in [from, until): the days a rate is earned between a deposit and the eve of a withdrawal. Constant time
	 * for the years 1990 to 2100 (the table), so a position with thousands of lots does not walk the calendar for each one.
	 */
	public static int count(LocalDate from, LocalDate until) {
		if (!from.isBefore(until)) {
			return 0;
		}
		if (inTable(from) && inTable(until)) {
			return CUMULATIVE[(int) ChronoUnit.DAYS.between(TABLE_FROM, until)] - CUMULATIVE[(int) ChronoUnit.DAYS.between(TABLE_FROM, from)];
		}
		int n = 0;
		for (LocalDate day = from; day.isBefore(until); day = day.plusDays(1)) {
			if (isBusinessDay(day)) {
				n++;
			}
		}
		return n;
	}

	/** Easter Sunday (Meeus). */
	private static LocalDate easter(int year) {
		int a = year % 19;
		int b = year / 100;
		int c = year % 100;
		int h = (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
		int l = (32 + 2 * (b % 4) + 2 * (c / 4) - h - (c % 4)) % 7;
		int n = h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
		return LocalDate.of(year, n / 31, n % 31 + 1);
	}

	/** Day with CDI: weekdays that are not national bank holidays. */
	public static boolean isBusinessDay(LocalDate date) {
		DayOfWeek weekday = date.getDayOfWeek();
		String monthDay = date.toString().substring(5);
		if (weekday == DayOfWeek.SATURDAY || weekday == DayOfWeek.SUNDAY || FIXED_HOLIDAYS.contains(monthDay)) {
			return false;
		}
		if (monthDay.equals(BLACK_CONSCIOUSNESS) && date.getYear() >= BLACK_CONSCIOUSNESS_SINCE) {
			return false;
		}
		LocalDate sunday = easter(date.getYear());
		// Carnival (Monday and Tuesday), Good Friday and Corpus Christi.
		for (int offset : new int[] {-48, -47, -2, 60}) {
			if (sunday.plusDays(offset).equals(date)) {
				return false;
			}
		}
		return true;
	}

}
