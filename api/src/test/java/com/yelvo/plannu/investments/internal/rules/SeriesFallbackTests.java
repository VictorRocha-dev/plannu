package com.yelvo.plannu.investments.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.Rates;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Days and rates are normally in order, and the walks use that; given out of order they must answer the same, one day or one
 * rate at a time.
 */
class SeriesFallbackTests {

	private static final FixedTerms TERMS = new FixedTerms(IndexKind.CDI, 1.0, null);

	private static Rates rates(boolean sorted) {
		List<Rate> daily = new ArrayList<>();
		for (int i = 0; i < 40; i++) {
			daily.add(new Rate(LocalDate.of(2026, 1, 5).plusDays(i), 0.0004 + i * 0.00001));
		}
		if (!sorted) {
			// Two in the middle swapped: the first and the last rate stay where they are.
			Collections.swap(daily, 10, 25);
		}
		return new Rates(daily, daily, List.of(), List.of());
	}

	private static List<Move> moves() {
		return List.of(Move.of(MoveKind.BUY, LocalDate.of(2026, 1, 7), null, 100_000), Move.of(MoveKind.BUY, LocalDate.of(2026, 1, 20), null, 50_000),
			Move.of(MoveKind.SELL, LocalDate.of(2026, 2, 3), null, 40_000));
	}

	@Test
	void ratesOutOfOrderGiveTheGrowthOfRatesInOrder() {
		LocalDate from = LocalDate.of(2026, 1, 6);
		LocalDate until = LocalDate.of(2026, 2, 12);
		double inOrder = Growth.of(TERMS, rates(true)).factor(from, until);
		assertThat(Growth.of(TERMS, rates(false)).factor(from, until)).isCloseTo(inOrder, org.assertj.core.api.Assertions.within(1e-12));
		assertThat(inOrder).isGreaterThan(1);
	}

	@Test
	void daysOutOfOrderAreAnsweredOneByOne() {
		List<LocalDate> days = new ArrayList<>(List.of(LocalDate.of(2026, 2, 10), LocalDate.of(2026, 1, 10), LocalDate.of(2026, 1, 25)));
		List<Positions.Valuation> valuations = Positions.valuations(AssetClass.FIXED, TERMS, moves(), rates(true), days);
		for (int i = 0; i < days.size(); i++) {
			Position expected = Positions.positionOf(AssetClass.FIXED, TERMS, moves(), rates(true), days.get(i));
			assertThat(valuations.get(i).valueCents()).isEqualTo(expected.valueCents());
			assertThat(valuations.get(i).costCents()).isEqualTo(expected.costCents());
		}
	}

	@Test
	void momentsOutOfOrderGiveTheSameSeriesPointByPoint() {
		List<String> ordered = List.of("2026-01-10T00:00:00Z", "2026-01-25T00:00:00Z", "2026-02-10T00:00:00Z");
		List<String> shuffled = List.of(ordered.get(2), ordered.get(0), ordered.get(1));
		List<SeriesHolding> holdings = List.of(new SeriesHolding("fixed:a", AssetClass.FIXED, TERMS, moves()));

		List<SeriesPoint> a = PortfolioSeries.series(holdings, Map.of(), ordered, rates(true));
		List<SeriesPoint> b = PortfolioSeries.series(holdings, Map.of(), shuffled, rates(true));

		assertThat(b.get(0)).isEqualTo(a.get(2));
		assertThat(b.get(1)).isEqualTo(a.get(0));
		assertThat(b.get(2)).isEqualTo(a.get(1));
		assertThat(a.get(2).flowCents()).isEqualTo(110_000);
	}

}
