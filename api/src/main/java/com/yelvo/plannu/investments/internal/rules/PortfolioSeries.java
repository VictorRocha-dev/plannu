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
		Double found = null;
		for (PricePoint p : points) {
			if (p.at().compareTo(at) > 0) {
				break;
			}
			found = p.price();
		}
		return found;
	}

	/**
	 * Value and cost at each moment. A quoted investment with no price yet at a moment counts by what it cost, so the line
	 * does not jump when its history starts later than the purchase.
	 */
	public static List<SeriesPoint> series(List<SeriesHolding> holdings, Map<String, List<PricePoint>> prices, List<String> moments, Rates rates) {
		List<SeriesPoint> out = new ArrayList<>();
		for (String at : moments) {
			LocalDate day = LocalDate.parse(at.substring(0, 10));
			long value = 0;
			long cost = 0;
			long flow = 0;
			for (SeriesHolding h : holdings) {
				for (Move m : h.moves()) {
					if (!m.date().isAfter(day) && (m.kind() == MoveKind.BUY || m.kind() == MoveKind.SELL)) {
						flow += m.kind() == MoveKind.BUY ? m.amountCents() : -m.amountCents();
					}
				}
				Position position = Positions.positionOf(h.assetClass(), h.terms(), h.moves(), rates, day);
				cost += position.costCents();
				if (!h.assetClass().quoted()) {
					value += position.valueCents() == null ? 0 : position.valueCents();
				}
				else {
					Double price = priceAt(prices.getOrDefault(h.key(), List.of()), at);
					value += price == null ? position.costCents() : Math.round(position.quantity() * price * 100);
				}
			}
			out.add(new SeriesPoint(at, value, cost, flow));
		}
		return out;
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
