package com.yelvo.plannu.planning.internal.rules;

import com.yelvo.plannu.planning.DailyChange;
import com.yelvo.plannu.planning.internal.dto.YieldKind;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

/**
 * What the money of the emergency reserve yields: the rate of each kind of yield and the estimate of what was earned
 * and not posted yet. Port of the yield functions of web/src/domain/reserve.ts. Rates are fractions (0.1365 = 13,65%).
 */
public final class ReserveYield {

	private static final int BUSINESS_DAYS_A_YEAR = 252;

	/** Poupança: 0,5% a month. The TR on top of it changes every day and is left out. */
	private static final double SAVINGS_RATE = Math.pow(1.005, 12) - 1;

	private static final Set<String> FIXED_HOLIDAYS = Set.of("01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "12-25");

	/** Dia da Consciência Negra, a national holiday from 2024 on (Lei 14.759/2023). */
	private static final String BLACK_CONSCIOUSNESS = "11-20";
	private static final int BLACK_CONSCIOUSNESS_SINCE = 2024;

	private ReserveYield() {
	}

	private static double perDay(double annual) {
		return Math.pow(1 + annual, 1.0 / BUSINESS_DAYS_A_YEAR) - 1;
	}

	/** What the money yields a year, before taxes. The share of the CDI applies to each day. */
	public static double annual(YieldKind kind, double cdiShare, double cdiRate, double fixedRate) {
		return switch (kind) {
			case CDI -> Math.pow(1 + perDay(cdiRate) * cdiShare, BUSINESS_DAYS_A_YEAR) - 1;
			case SAVINGS -> SAVINGS_RATE;
			case FIXED -> fixedRate;
			case NONE -> 0;
		};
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

	/**
	 * Estimated yield, before taxes, from the day after {@code since} up to {@code until} (both days closed).
	 * {@code opening} is the balance at the end of {@code since}; each business day yields on the balance the day
	 * started with.
	 */
	public static long accrued(long opening, Iterable<DailyChange> changes, LocalDate since, LocalDate until, double annual) {
		double rate = perDay(annual);
		if (rate <= 0) {
			return 0;
		}
		Map<LocalDate, Long> byDay = new HashMap<>();
		for (DailyChange change : changes) {
			byDay.merge(change.date(), change.cents(), Long::sum);
		}
		double balance = opening;
		double earned = 0;
		for (LocalDate day = since.plusDays(1); !day.isAfter(until); day = day.plusDays(1)) {
			if (isBusinessDay(day)) {
				earned += Math.max(0, balance + earned) * rate;
			}
			balance += byDay.getOrDefault(day, 0L);
		}
		return Math.round(earned);
	}

}
