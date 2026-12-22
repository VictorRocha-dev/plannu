package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.Rates;
import com.yelvo.plannu.shared.time.BusinessDays;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * What one real put in on a day is worth on another, for the terms of one investment: the compound growth of the CDI, the
 * Selic, a fixed rate, the IPCA or the poupança. Port of growth of web/src/domain/investments.ts.
 *
 * <p>A position asks this once per lot and per sell, so the cost of one answer decides how long a position takes. The
 * business days are counted from a table, and a window of rates is a quotient of cumulative products (found by binary
 * search) instead of a walk over every rate or every month. Short windows are still multiplied one by one, in order, so
 * what the tests of the port expect comes out bit for bit; only the long ones use the quotient.
 */
public final class Growth {

	private static final int BUSINESS_DAYS_A_YEAR = 252;
	private static final double DEFAULT_DAILY = Math.pow(1 + Positions.DEFAULT_CDI_RATE, 1.0 / BUSINESS_DAYS_A_YEAR) - 1;
	/** Poupança without a published rate: 0,5% a month. */
	private static final double DEFAULT_SAVINGS = 0.005;
	/** A window of this many factors or fewer is multiplied directly. */
	private static final int DIRECT = 64;
	/** The months the cumulative products cover; outside them the months are walked. */
	private static final YearMonth TABLE_FROM = YearMonth.of(1990, 1);
	private static final int TABLE_MONTHS = 111 * 12;
	/** Poupança deposits count from the day they are made, up to the 28th (the 29th on counts from the 1st). */
	private static final int SAVINGS_DAYS = 28;

	private static final Growth NONE = new Growth(null, Rates.NONE);

	private final FixedTerms terms;
	private final Rates rates;
	private Daily daily;
	private Months months;
	private Savings savings;

	private Growth(FixedTerms terms, Rates rates) {
		this.terms = terms;
		this.rates = rates;
	}

	/** The growth of these terms over these rates; with no terms (funds) nothing grows by itself. */
	public static Growth of(FixedTerms terms, Rates rates) {
		return terms == null ? NONE : new Growth(terms, rates);
	}

	/** What one real put in on {@code from} is worth on {@code until}, before taxes. */
	public double factor(LocalDate from, LocalDate until) {
		if (terms == null) {
			return 1;
		}
		LocalDate end = terms.maturity() != null && terms.maturity().isBefore(until) ? terms.maturity() : until;
		if (!end.isAfter(from)) {
			return 1;
		}
		return switch (terms.index()) {
			case CDI -> daily(true).growth(from, end);
			case SELIC -> daily(false).growth(from, end);
			case PREFIXED -> aYear(from, end);
			case IPCA -> months().inflation(from, end) * aYear(from, end);
			case SAVINGS -> savings().growth(from, end);
		};
	}

	private double aYear(LocalDate from, LocalDate end) {
		return Math.pow(1 + terms.rate(), (double) BusinessDays.count(from, end) / BUSINESS_DAYS_A_YEAR);
	}

	private Daily daily(boolean cdi) {
		if (daily == null) {
			daily = new Daily(cdi ? rates.cdi() : rates.selic(), terms.rate());
		}
		return daily;
	}

	private Months months() {
		if (months == null) {
			months = new Months(rates.ipca());
		}
		return months;
	}

	private Savings savings() {
		if (savings == null) {
			savings = new Savings(rates.savings());
		}
		return savings;
	}

	/** The index of the first position of {@code days} that is not before {@code day}; the days are in ascending order. */
	private static int lowerBound(LocalDate[] days, LocalDate day) {
		int low = 0;
		int high = days.length;
		while (low < high) {
			int middle = (low + high) >>> 1;
			if (days[middle].isBefore(day)) {
				low = middle + 1;
			}
			else {
				high = middle;
			}
		}
		return low;
	}

	// ---- CDI and Selic: a rate each business day

	private static final class Daily {

		private final List<Rate> rates;
		private final double share;
		private final LocalDate[] days;
		private final boolean sorted;
		private double[] cumulative;

		Daily(List<Rate> rates, double share) {
			this.rates = rates;
			this.share = share;
			this.days = rates.stream().map(Rate::date).toArray(LocalDate[]::new);
			boolean ascending = true;
			for (int i = 1; i < days.length && ascending; i++) {
				ascending = !days[i].isBefore(days[i - 1]);
			}
			this.sorted = ascending;
		}

		/** Growth over the business days of [from, until): the money of a day yields for the next one. */
		double growth(LocalDate from, LocalDate until) {
			if (rates.isEmpty()) {
				return Math.pow(1 + DEFAULT_DAILY * share, BusinessDays.count(from, until));
			}
			Rate first = rates.get(0);
			Rate last = rates.get(rates.size() - 1);
			double factor = published(from, until);
			// Days before the first or after the last published rate take the nearest one.
			LocalDate next = last.date().plusDays(1);
			int before = BusinessDays.count(from, until.isBefore(first.date()) ? until : first.date());
			int after = BusinessDays.count(from.isAfter(next) ? from : next, until);
			return factor * Math.pow(1 + first.value() * share, before) * Math.pow(1 + last.value() * share, after);
		}

		/** The product of the published rates dated in [from, until). */
		private double published(LocalDate from, LocalDate until) {
			if (!sorted) {
				double factor = 1;
				for (Rate r : rates) {
					if (!r.date().isBefore(from) && r.date().isBefore(until)) {
						factor *= 1 + r.value() * share;
					}
				}
				return factor;
			}
			int low = lowerBound(days, from);
			int high = lowerBound(days, until);
			if (high - low <= DIRECT) {
				double factor = 1;
				for (int i = low; i < high; i++) {
					factor *= 1 + rates.get(i).value() * share;
				}
				return factor;
			}
			if (cumulative == null) {
				cumulative = new double[rates.size() + 1];
				cumulative[0] = 1;
				for (int i = 0; i < rates.size(); i++) {
					cumulative[i + 1] = cumulative[i] * (1 + rates.get(i).value() * share);
				}
			}
			return cumulative[high] / cumulative[low];
		}

	}

	// ---- IPCA: a rate each month, in proportion to its days

	private static final class Months {

		private final Map<YearMonth, Double> byMonth = new HashMap<>();
		private final Rate last;
		private double[] cumulative;

		Months(List<Rate> rates) {
			rates.forEach(r -> byMonth.put(YearMonth.from(r.date()), r.value()));
			this.last = rates.isEmpty() ? null : rates.get(rates.size() - 1);
		}

		/** A month not published yet repeats the last one. */
		private double rateOf(YearMonth month) {
			return byMonth.containsKey(month) ? byMonth.get(month)
				: last != null && month.isAfter(YearMonth.from(last.date())) ? last.value() : 0;
		}

		private double part(YearMonth month, LocalDate from, LocalDate until) {
			LocalDate next = month.plusMonths(1).atDay(1);
			LocalDate start = from.isAfter(month.atDay(1)) ? from : month.atDay(1);
			LocalDate end = until.isBefore(next) ? until : next;
			long days = ChronoUnit.DAYS.between(start, end);
			return Math.pow(1 + rateOf(month), (double) days / month.lengthOfMonth());
		}

		/** IPCA of [from, until), each month in proportion to its days. */
		double inflation(LocalDate from, LocalDate until) {
			YearMonth first = YearMonth.from(from);
			YearMonth lastMonth = YearMonth.from(until.minusDays(1));
			long count = ChronoUnit.MONTHS.between(first, lastMonth) + 1;
			boolean inTable = !first.isBefore(TABLE_FROM) && lastMonth.isBefore(TABLE_FROM.plusMonths(TABLE_MONTHS));
			double factor = 1;
			if (count <= DIRECT || !inTable) {
				for (YearMonth month = first; month.atDay(1).isBefore(until); month = month.plusMonths(1)) {
					factor *= part(month, from, until);
				}
				return factor;
			}
			// The months between the first and the last are whole ones: their exponent is exactly 1.
			factor *= part(first, from, until);
			factor *= wholeMonths(first.plusMonths(1), lastMonth);
			return factor * part(lastMonth, from, until);
		}

		/** The product of (1 + rate) of the months in [from, until). */
		private double wholeMonths(YearMonth from, YearMonth until) {
			if (cumulative == null) {
				cumulative = new double[TABLE_MONTHS + 1];
				cumulative[0] = 1;
				for (int i = 0; i < TABLE_MONTHS; i++) {
					cumulative[i + 1] = cumulative[i] * (1 + rateOf(TABLE_FROM.plusMonths(i)));
				}
			}
			int low = (int) ChronoUnit.MONTHS.between(TABLE_FROM, from);
			int high = (int) ChronoUnit.MONTHS.between(TABLE_FROM, until);
			return cumulative[high] / cumulative[low];
		}

	}

	// ---- poupança: a rate once a month, on the day of the deposit

	private static final class Savings {

		private final Map<LocalDate, Double> byDate = new HashMap<>();
		private final double usual;
		/** By day of the month: the product of the rates of that day in each month of the table. */
		private final double[][] cumulative = new double[SAVINGS_DAYS + 1][];

		Savings(List<Rate> rates) {
			rates.forEach(r -> byDate.put(r.date(), r.value()));
			this.usual = rates.isEmpty() ? DEFAULT_SAVINGS : rates.get(rates.size() - 1).value();
		}

		/** Poupança yields once a month, on the day of the deposit; deposits from the 29th on count from the 1st. */
		double growth(LocalDate from, LocalDate until) {
			LocalDate start = from.getDayOfMonth() > SAVINGS_DAYS ? YearMonth.from(from).plusMonths(1).atDay(1) : from;
			long months = Math.max(0, ChronoUnit.MONTHS.between(start, until));
			YearMonth first = YearMonth.from(start);
			boolean inTable = !first.isBefore(TABLE_FROM) && first.plusMonths(months).isBefore(TABLE_FROM.plusMonths(TABLE_MONTHS));
			double factor = 1;
			if (months <= DIRECT || !inTable) {
				for (int i = 1; !start.plusMonths(i).isAfter(until); i++) {
					factor *= 1 + byDate.getOrDefault(start.plusMonths(i - 1), usual);
				}
				return factor;
			}
			double[] table = table(start.getDayOfMonth());
			int low = (int) ChronoUnit.MONTHS.between(TABLE_FROM, first);
			return table[low + (int) months] / table[low];
		}

		private double[] table(int day) {
			if (cumulative[day] == null) {
				double[] table = new double[TABLE_MONTHS + 1];
				table[0] = 1;
				for (int i = 0; i < TABLE_MONTHS; i++) {
					YearMonth month = TABLE_FROM.plusMonths(i);
					table[i + 1] = table[i] * (1 + byDate.getOrDefault(month.atDay(day), usual));
				}
				cumulative[day] = table;
			}
			return cumulative[day];
		}

	}

}
