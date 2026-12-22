package com.yelvo.plannu.investments.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.Rates;
import com.yelvo.plannu.shared.time.BusinessDays;
import java.time.Duration;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Growth answers over a long window from cumulative products. It must agree with multiplying the rates one by one (a chain of
 * short windows is that), and a position with thousands of lots and an evolution over many days must finish in seconds.
 */
class GrowthScaleTests {

	private static final LocalDate START = LocalDate.of(1995, 1, 2);

	private static Rates rates() {
		Random random = new Random(11);
		List<Rate> daily = new ArrayList<>();
		for (LocalDate day = START; day.isBefore(LocalDate.of(2027, 1, 1)); day = day.plusDays(1)) {
			if (BusinessDays.isBusinessDay(day)) {
				daily.add(new Rate(day, 0.0003 + random.nextDouble() * 0.0004));
			}
		}
		List<Rate> monthly = new ArrayList<>();
		for (YearMonth month = YearMonth.from(START); month.isBefore(YearMonth.of(2027, 1)); month = month.plusMonths(1)) {
			monthly.add(new Rate(month.atDay(1), 0.002 + random.nextDouble() * 0.004));
		}
		return new Rates(daily, daily, monthly, monthly);
	}

	private static double chained(Growth growth, LocalDate from, LocalDate until) {
		double product = 1;
		LocalDate step = from;
		while (step.isBefore(until)) {
			LocalDate next = step.plusDays(5).isAfter(until) ? until : step.plusDays(5);
			product *= growth.factor(step, next);
			step = next;
		}
		return product;
	}

	@Test
	void aLongWindowAgreesWithTheProductOfShortOnesForEveryIndex() {
		Rates rates = rates();
		for (IndexKind index : List.of(IndexKind.CDI, IndexKind.SELIC, IndexKind.IPCA)) {
			Growth growth = Growth.of(new FixedTerms(index, 1.0, null), rates);
			double whole = growth.factor(LocalDate.of(1996, 3, 4), LocalDate.of(2024, 9, 10));
			// IPCA grows by whole months, so the chain is compared for the daily indexes only.
			if (index != IndexKind.IPCA) {
				assertThat(whole).isCloseTo(chained(growth, LocalDate.of(1996, 3, 4), LocalDate.of(2024, 9, 10)), within(whole * 1e-9));
			}
			assertThat(whole).isGreaterThan(1);
		}
	}

	@Test
	void aLongWindowOfAFixedRateAndOfTheSavingsDoesNotWalkEveryMonth() {
		Rates rates = rates();
		Growth savings = Growth.of(new FixedTerms(IndexKind.SAVINGS, 1.0, null), rates);
		double a = savings.factor(LocalDate.of(1996, 3, 4), LocalDate.of(2000, 3, 4));
		double b = savings.factor(LocalDate.of(2000, 3, 4), LocalDate.of(2010, 3, 4));
		double whole = savings.factor(LocalDate.of(1996, 3, 4), LocalDate.of(2010, 3, 4));
		assertThat(whole).isCloseTo(a * b, within(whole * 1e-9));
	}

	@Test
	void thousandsOfLotsOverThirtyYearsIsAMatterOfSeconds() {
		Rates rates = rates();
		FixedTerms terms = new FixedTerms(IndexKind.CDI, 1.1, null);
		List<Move> moves = new ArrayList<>();
		LocalDate day = START;
		for (int i = 0; i < 5_000; i++) {
			day = day.plusDays(2);
			moves.add(Move.of(i % 10 == 9 ? MoveKind.SELL : MoveKind.BUY, day, null, i % 10 == 9 ? 90_000 : 100_000));
		}
		assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
			Position end = Positions.positionOf(AssetClass.FIXED, terms, moves, rates, LocalDate.of(2026, 12, 15));
			assertThat(end.valueCents()).isNotNull().isPositive();
		});
	}

	@Test
	void theValuationOfEachDayIsTheOneOfThePositionOfThatDay() {
		Rates rates = rates();
		FixedTerms terms = new FixedTerms(IndexKind.CDI, 1.0, null);
		Random random = new Random(3);
		List<Move> moves = new ArrayList<>();
		LocalDate day = LocalDate.of(2020, 1, 6);
		for (int i = 0; i < 60; i++) {
			day = day.plusDays(1 + random.nextInt(9));
			moves.add(i % 4 == 3 ? Move.of(MoveKind.SELL, day, null, 30_000 + random.nextInt(20_000))
				: Move.of(MoveKind.BUY, day, null, 50_000 + random.nextInt(50_000)));
		}
		List<LocalDate> days = new ArrayList<>();
		for (LocalDate d = LocalDate.of(2019, 12, 1); d.isBefore(LocalDate.of(2022, 1, 1)); d = d.plusDays(3)) {
			days.add(d);
		}

		List<Positions.Valuation> walked = Positions.valuations(AssetClass.FIXED, terms, moves, rates, days);

		for (int i = 0; i < days.size(); i++) {
			Position expected = Positions.positionOf(AssetClass.FIXED, terms, moves, rates, days.get(i));
			assertThat(walked.get(i).costCents()).as("cost %s", days.get(i)).isEqualTo(expected.costCents());
			assertThat(walked.get(i).valueCents()).as("value %s", days.get(i)).isEqualTo(expected.valueCents());
			assertThat(walked.get(i).quantity()).as("quantity %s", days.get(i)).isEqualTo(expected.quantity());
		}
	}

}
