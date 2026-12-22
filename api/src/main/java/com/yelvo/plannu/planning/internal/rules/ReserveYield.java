package com.yelvo.plannu.planning.internal.rules;

import com.yelvo.plannu.planning.DailyChange;
import com.yelvo.plannu.planning.internal.dto.YieldKind;
import com.yelvo.plannu.shared.time.BusinessDays;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

/**
 * What the money of the emergency reserve yields: the rate of each kind of yield and the estimate of what was earned
 * and not posted yet. Port of the yield functions of web/src/domain/reserve.ts. Rates are fractions (0.1365 = 13,65%).
 */
public final class ReserveYield {

	private static final int BUSINESS_DAYS_A_YEAR = 252;

	/** Poupança: 0,5% a month. The TR on top of it changes every day and is left out. */
	private static final double SAVINGS_RATE = Math.pow(1.005, 12) - 1;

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

	/** Day with CDI: weekdays that are not national bank holidays. */
	public static boolean isBusinessDay(LocalDate date) {
		return BusinessDays.isBusinessDay(date);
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
