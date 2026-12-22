package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.market.Rates;
import java.time.LocalDate;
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

	/** What one real put in on {@code from} is worth on {@code until}, before taxes. With no terms (funds) it does not grow by itself. */
	public static double growth(FixedTerms terms, Rates rates, LocalDate from, LocalDate until) {
		return Growth.of(terms, rates).factor(from, until);
	}

	private record Lot(LocalDate since, double base) {
	}

	/**
	 * The moves worked out one at a time, so a position can be read after each of them without starting over. The state
	 * after the moves up to a day is what {@link #positionOf} answers for that day.
	 */
	public static final class Walk {

		private final boolean quoted;
		private final Growth growth;
		private final Map<Integer, Long> gains = new HashMap<>();
		private List<Lot> lots = new ArrayList<>();
		private double quantity;
		private long cost;
		private long realized;
		private long dividends;

		public Walk(AssetClass assetClass, FixedTerms terms, Rates rates) {
			this.quoted = assetClass.quoted();
			this.growth = Growth.of(terms, rates);
		}

		private Walk(Walk from) {
			this.quoted = from.quoted;
			this.growth = from.growth;
			this.lots = new ArrayList<>(from.lots);
			this.quantity = from.quantity;
			this.cost = from.cost;
			this.realized = from.realized;
			this.dividends = from.dividends;
		}

		/** The state so far, to try a move on without keeping it; the gains already found are not copied. */
		public Walk copy() {
			return new Walk(this);
		}

		/** The gain of the sell at {@code index}, once it was applied; null otherwise. */
		public Long gain(int index) {
			return gains.get(index);
		}

		/** Applies the move at {@code index} of the list. Throws {@link PositionFailure} for a sell that takes out what is not there. */
		public void apply(int index, Move m) {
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
				sell(index, m);
			}
		}

		private void sell(int index, Move m) {
			double held = quoted ? quantity : worth(m.date());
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
				List<Lot> left = new ArrayList<>(lots.size());
				for (Lot lot : lots) {
					left.add(new Lot(lot.since(), lot.base() * (1 - share)));
				}
				lots = left;
			}
			realized += m.amountCents() - costOut;
			gains.put(index, m.amountCents() - costOut);
		}

		private double worth(LocalDate date) {
			double sum = 0;
			for (Lot lot : lots) {
				sum += lot.base() * growth.factor(lot.since(), date);
			}
			return sum;
		}

		Position position(LocalDate until) {
			return new Position(quantity, cost, quoted ? null : Math.round(worth(until)), realized, dividends,
				quoted ? quantity == 0 : lots.isEmpty(), gains);
		}

		Valuation valuation(LocalDate until) {
			return new Valuation(quantity, cost, quoted ? null : Math.round(worth(until)));
		}

	}

	/** What an investment held and was worth on a day: the part of a {@link Position} a chart needs. */
	public record Valuation(double quantity, long costCents, Long valueCents) {
	}

	/**
	 * Moves must come in the order they happened; those after {@code until} are left out. A sell with no cost fixed yet
	 * throws {@link PositionFailure} when it takes out what is not there.
	 */
	public static Position positionOf(AssetClass assetClass, FixedTerms terms, List<Move> moves, Rates rates, LocalDate until) {
		Walk walk = new Walk(assetClass, terms, rates);
		for (int i = 0; i < moves.size(); i++) {
			if (!moves.get(i).date().isAfter(until)) {
				walk.apply(i, moves.get(i));
			}
		}
		return walk.position(until);
	}

	/**
	 * The position on each of {@code days} (in ascending order), the moves worked out once for all of them: the answer for a
	 * day is the one {@link #positionOf} gives for it. Moves out of date order (or days out of order) are answered day by day.
	 */
	public static List<Valuation> valuations(AssetClass assetClass, FixedTerms terms, List<Move> moves, Rates rates, List<LocalDate> days) {
		if (!ascending(days) || !ascending(moves.stream().map(Move::date).toList())) {
			return days.stream().map(day -> {
				Position p = positionOf(assetClass, terms, moves, rates, day);
				return new Valuation(p.quantity(), p.costCents(), p.valueCents());
			}).toList();
		}
		Walk walk = new Walk(assetClass, terms, rates);
		List<Valuation> out = new ArrayList<>(days.size());
		int next = 0;
		for (LocalDate day : days) {
			while (next < moves.size() && !moves.get(next).date().isAfter(day)) {
				walk.apply(next, moves.get(next));
				next++;
			}
			out.add(walk.valuation(day));
		}
		return out;
	}

	private static boolean ascending(List<LocalDate> dates) {
		for (int i = 1; i < dates.size(); i++) {
			if (dates.get(i).isBefore(dates.get(i - 1))) {
				return false;
			}
		}
		return true;
	}

}
