package com.yelvo.plannu.investments.internal.rules;

import com.yelvo.plannu.market.Rates;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * What the whole portfolio was worth over time. Port of web/src/domain/portfolio.ts (the series; the shares and the
 * highlights of the screens stay in the web). Pure functions; money in cents.
 */
public final class PortfolioSeries {

	/** What the investments earned between the first and the last point. {@code ratio} is null with no base. */
	public record Change(long cents, Double ratio) {
	}

	private PortfolioSeries() {
	}

	/** Last price at or before {@code at}; null before the first one. */
	public static Double priceAt(List<PricePoint> points, String at) {
		// The points are in ascending order: the first one after the moment is found by halving, not by walking.
		int low = 0;
		int high = points.size();
		while (low < high) {
			int middle = (low + high) >>> 1;
			if (points.get(middle).at().compareTo(at) > 0) {
				high = middle;
			}
			else {
				low = middle + 1;
			}
		}
		return low == 0 ? null : points.get(low - 1).price();
	}

	/**
	 * Value and cost at each moment. A quoted investment with no price yet at a moment counts by what it cost, so the line
	 * does not jump when its history starts later than the purchase.
	 */
	public static List<SeriesPoint> series(List<SeriesHolding> holdings, Map<String, List<PricePoint>> prices, List<String> moments, Rates rates) {
		List<LocalDate> days = moments.stream().map(at -> LocalDate.parse(at.substring(0, 10))).toList();
		long[] value = new long[moments.size()];
		long[] cost = new long[moments.size()];
		long[] flow = new long[moments.size()];
		for (SeriesHolding h : holdings) {
			// The moves are worked out once for all the moments, not once for each of them.
			List<Positions.Valuation> valuations = Positions.valuations(h.assetClass(), h.terms(), h.moves(), rates, days);
			List<PricePoint> history = prices.getOrDefault(h.key(), List.of());
			for (int i = 0; i < moments.size(); i++) {
				Positions.Valuation position = valuations.get(i);
				cost[i] += position.costCents();
				if (!h.assetClass().quoted()) {
					value[i] += position.valueCents() == null ? 0 : position.valueCents();
				}
				else {
					Double price = priceAt(history, moments.get(i));
					value[i] += price == null ? position.costCents() : Math.round(position.quantity() * price * 100);
				}
			}
			addFlow(h.moves(), days, flow);
		}
		List<SeriesPoint> out = new ArrayList<>(moments.size());
		for (int i = 0; i < moments.size(); i++) {
			out.add(new SeriesPoint(moments.get(i), value[i], cost[i], flow[i]));
		}
		return out;
	}

	/** Money put in (buys) less money taken out (sells) up to each day: every move counts once for the days from its own on. */
	private static void addFlow(List<Move> moves, List<LocalDate> days, long[] flow) {
		boolean ascending = true;
		for (int i = 1; i < days.size() && ascending; i++) {
			ascending = !days.get(i).isBefore(days.get(i - 1));
		}
		long[] steps = new long[days.size() + 1];
		for (Move m : moves) {
			if (m.kind() != MoveKind.BUY && m.kind() != MoveKind.SELL) {
				continue;
			}
			long signed = m.kind() == MoveKind.BUY ? m.amountCents() : -m.amountCents();
			if (ascending) {
				steps[firstOnOrAfter(days, m.date())] += signed;
			}
			else {
				for (int i = 0; i < days.size(); i++) {
					if (!m.date().isAfter(days.get(i))) {
						flow[i] += signed;
					}
				}
			}
		}
		long running = 0;
		for (int i = 0; ascending && i < days.size(); i++) {
			running += steps[i];
			flow[i] += running;
		}
	}

	/** The index of the first of the (ascending) days that is not before {@code date}. */
	private static int firstOnOrAfter(List<LocalDate> days, LocalDate date) {
		int low = 0;
		int high = days.size();
		while (low < high) {
			int middle = (low + high) >>> 1;
			if (days.get(middle).isBefore(date)) {
				low = middle + 1;
			}
			else {
				high = middle;
			}
		}
		return low;
	}

	/** What the investments themselves earned between the first and the last point: money put in or taken out is left out. */
	public static Change change(List<SeriesPoint> points) {
		if (points.isEmpty()) {
			return new Change(0, null);
		}
		SeriesPoint first = points.get(0);
		SeriesPoint last = points.get(points.size() - 1);
		long cents = last.valueCents() - first.valueCents() - (last.flowCents() - first.flowCents());
		// Money put in during the range also worked for it.
		long base = first.valueCents() + Math.max(0, last.flowCents() - first.flowCents());
		return new Change(cents, base > 0 ? (double) cents / base : null);
	}

}
