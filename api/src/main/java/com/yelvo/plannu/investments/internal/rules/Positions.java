package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.Rates;
import com.yelvo.plannu.shared.time.BusinessDays;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Investments: what each one is worth, from its moves and the market rates. Port of web/src/domain/investments.ts: pure
 * functions, money in cents, rates as fractions.
 */
public final class Positions {

	/** The CDI of the emergency reserve plan, used while no rate was published. */
	public static final double DEFAULT_CDI_RATE = 0.1365;

	private static final int BUSINESS_DAYS_A_YEAR = 252;
	private static final double DEFAULT_DAILY = Math.pow(1 + DEFAULT_CDI_RATE, 1.0 / BUSINESS_DAYS_A_YEAR) - 1;
	/** Poupança without a published rate: 0,5% a month. */
	private static final double DEFAULT_SAVINGS = 0.005;
	private static final double QUANTITY_SCALE = 1e8;
	/** Below half a cent the estimate and the amount typed are the same. */
	private static final double HALF_CENT = 0.5;
	private static final Pattern SYMBOL = Pattern.compile("^[A-Z0-9]{1,15}$");

	private Positions() {
	}

	/** Symbol of B3 or of a coin, as the providers take it. */
	public static boolean isSymbol(String s) {
		return s != null && SYMBOL.matcher(s).matches();
	}

	/** Quantities keep 8 decimals, enough for any coin. */
	public static double roundQuantity(double n) {
		return Math.round(n * QUANTITY_SCALE) / QUANTITY_SCALE;
	}

	private static int businessDays(LocalDate from, LocalDate until) {
		int n = 0;
		for (LocalDate day = from; day.isBefore(until); day = day.plusDays(1)) {
			if (BusinessDays.isBusinessDay(day)) {
				n++;
			}
		}
		return n;
	}

	/** Growth over the business days of [from, until): the money of a day yields for the next one. */
	private static double dailyGrowth(List<Rate> rates, double share, LocalDate from, LocalDate until) {
		if (rates.isEmpty()) {
			return Math.pow(1 + DEFAULT_DAILY * share, businessDays(from, until));
		}
		Rate first = rates.get(0);
		Rate last = rates.get(rates.size() - 1);
		double factor = 1;
		for (Rate r : rates) {
			if (!r.date().isBefore(from) && r.date().isBefore(until)) {
				factor *= 1 + r.value() * share;
			}
		}
		// Days before the first or after the last published rate take the nearest one.
		LocalDate next = last.date().plusDays(1);
		int before = businessDays(from, until.isBefore(first.date()) ? until : first.date());
		int after = businessDays(from.isAfter(next) ? from : next, until);
		return factor * Math.pow(1 + first.value() * share, before) * Math.pow(1 + last.value() * share, after);
	}

	/** IPCA of [from, until), each month in proportion to its days. A month not published yet repeats the last one. */
	private static double inflation(List<Rate> rates, LocalDate from, LocalDate until) {
		Map<YearMonth, Double> byMonth = new HashMap<>();
		rates.forEach(r -> byMonth.put(YearMonth.from(r.date()), r.value()));
		Rate last = rates.isEmpty() ? null : rates.get(rates.size() - 1);
		double factor = 1;
		for (YearMonth month = YearMonth.from(from); month.atDay(1).isBefore(until); month = month.plusMonths(1)) {
			LocalDate next = month.plusMonths(1).atDay(1);
			LocalDate start = from.isAfter(month.atDay(1)) ? from : month.atDay(1);
			LocalDate end = until.isBefore(next) ? until : next;
			long days = ChronoUnit.DAYS.between(start, end);
			double rate = byMonth.containsKey(month) ? byMonth.get(month)
				: last != null && month.isAfter(YearMonth.from(last.date())) ? last.value() : 0;
			factor *= Math.pow(1 + rate, (double) days / month.lengthOfMonth());
		}
		return factor;
	}

	/** Poupança yields once a month, on the day of the deposit; deposits from the 29th on count from the 1st. */
	private static double savingsGrowth(List<Rate> rates, LocalDate from, LocalDate until) {
		LocalDate start = from.getDayOfMonth() > 28 ? YearMonth.from(from).plusMonths(1).atDay(1) : from;
		Map<LocalDate, Double> byDate = new HashMap<>();
		rates.forEach(r -> byDate.put(r.date(), r.value()));
		double usual = rates.isEmpty() ? DEFAULT_SAVINGS : rates.get(rates.size() - 1).value();
		double factor = 1;
		for (int i = 1; !start.plusMonths(i).isAfter(until); i++) {
			factor *= 1 + byDate.getOrDefault(start.plusMonths(i - 1), usual);
		}
		return factor;
	}

	/** What one real put in on {@code from} is worth on {@code until}, before taxes. With no terms (funds) it does not grow by itself. */
	public static double growth(FixedTerms terms, Rates rates, LocalDate from, LocalDate until) {
		if (terms == null) {
			return 1;
		}
		LocalDate end = terms.maturity() != null && terms.maturity().isBefore(until) ? terms.maturity() : until;
		if (!end.isAfter(from)) {
			return 1;
		}
		return switch (terms.index()) {
			case CDI -> dailyGrowth(rates.cdi(), terms.rate(), from, end);
			case SELIC -> dailyGrowth(rates.selic(), terms.rate(), from, end);
			case PREFIXED -> aYear(terms, from, end);
			case IPCA -> inflation(rates.ipca(), from, end) * aYear(terms, from, end);
			case SAVINGS -> savingsGrowth(rates.savings(), from, end);
		};
	}

	private static double aYear(FixedTerms terms, LocalDate from, LocalDate end) {
		return Math.pow(1 + terms.rate(), (double) businessDays(from, end) / BUSINESS_DAYS_A_YEAR);
	}

	private record Lot(LocalDate since, double base) {
	}

	/**
	 * Moves must come in the order they happened; those after {@code until} are left out. A sell with no cost fixed yet
	 * throws {@link PositionFailure} when it takes out what is not there.
	 */
	public static Position positionOf(AssetClass assetClass, FixedTerms terms, List<Move> moves, Rates rates, LocalDate until) {
		boolean quoted = assetClass.quoted();
		Map<Integer, Long> gains = new HashMap<>();
		List<Lot> lots = new ArrayList<>();
		double quantity = 0;
		long cost = 0;
		long realized = 0;
		long dividends = 0;

		for (int i = 0; i < moves.size(); i++) {
			Move m = moves.get(i);
			if (m.date().isAfter(until)) {
				continue;
			}
			if (m.kind() == MoveKind.DIVIDEND) {
				dividends += m.amountCents();
			}
			else if (m.kind() == MoveKind.VALUE) {
				if (!quoted) {
					lots = new ArrayList<>(List.of(new Lot(m.date(), m.amountCents())));
				}
			}
			else if (m.kind() == MoveKind.BUY) {
				cost += m.amountCents();
				if (quoted) {
					quantity = roundQuantity(quantity + (m.quantity() == null ? 0 : m.quantity()));
				}
				else {
					lots.add(new Lot(m.date(), m.amountCents()));
				}
			}
			else {
				double held = quoted ? quantity : worth(lots, terms, rates, m.date());
				double taken = quoted ? (m.quantity() == null ? 0 : m.quantity()) : m.amountCents();
				Long fixed = m.costOutCents();
				if (fixed == null && held <= 0) {
					throw new PositionFailure(PositionFailure.Reason.NOTHING_HELD);
				}
				if (fixed == null && quoted && taken > held) {
					throw new PositionFailure(PositionFailure.Reason.MORE_THAN_HELD);
				}
				// With the cost fixed, only that cost says whether the sell took everything: rates revised later may not
				// empty a position the account still holds.
				boolean all = m.closes() || (fixed != null ? fixed >= cost : quoted ? taken >= held : taken >= held - HALF_CENT);
				double share = all || held <= 0 ? 1 : Math.min(1, taken / held);
				long costOut = fixed != null ? fixed : all ? cost : Math.round(cost * share);
				cost = Math.max(0, cost - costOut);
				if (quoted) {
					quantity = all ? 0 : roundQuantity(quantity - taken);
				}
				if (all) {
					lots = new ArrayList<>();
				}
				else {
					List<Lot> left = new ArrayList<>();
					for (Lot lot : lots) {
						left.add(new Lot(lot.since(), lot.base() * (1 - share)));
					}
					lots = left;
				}
				realized += m.amountCents() - costOut;
				gains.put(i, m.amountCents() - costOut);
			}
		}
		return new Position(quantity, cost, quoted ? null : Math.round(worth(lots, terms, rates, until)), realized, dividends,
			quoted ? quantity == 0 : lots.isEmpty(), gains);
	}

	private static double worth(List<Lot> lots, FixedTerms terms, Rates rates, LocalDate date) {
		double sum = 0;
		for (Lot lot : lots) {
			sum += lot.base() * growth(terms, rates, lot.since(), date);
		}
		return sum;
	}

}
