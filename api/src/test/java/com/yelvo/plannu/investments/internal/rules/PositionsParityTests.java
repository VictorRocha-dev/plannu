package com.yelvo.plannu.investments.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.Rates;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Port of web/test/investments.test.ts (growth, positionOf and the symbols; the allocation of the screens stays in the web).
 * Calendar: 2026-12-07 is a Monday, 2026-12-11 a Friday, and Christmas of 2026 falls on a Friday.
 */
class PositionsParityTests {

	private static final double TOLERANCE = 1e-12;
	private static final LocalDate END = LocalDate.parse("2026-12-31");

	private static LocalDate d(String date) {
		return LocalDate.parse(date);
	}

	private static FixedTerms terms(IndexKind index) {
		return terms(index, 1, null);
	}

	private static FixedTerms terms(IndexKind index, double rate) {
		return terms(index, rate, null);
	}

	private static FixedTerms terms(IndexKind index, double rate, String maturity) {
		return new FixedTerms(index, rate, maturity == null ? null : d(maturity));
	}

	private static Rates cdi(List<Rate> cdi) {
		return new Rates(cdi, List.of(), List.of(), List.of());
	}

	private static Rate rate(String date, double value) {
		return new Rate(d(date), value);
	}

	/** Five different values, so a wrong day shows in the result. */
	private static final List<Rate> WEEK = List.of(rate("2026-12-07", 0.0005), rate("2026-12-08", 0.0006), rate("2026-12-09", 0.0007),
		rate("2026-12-10", 0.0008), rate("2026-12-11", 0.0009));

	/** 13,65% a year, what the app takes when the Banco Central never answered. */
	private static final double DEFAULT_DAILY = Math.pow(1.1365, 1.0 / 252) - 1;

	private static double growth(FixedTerms terms, Rates rates, String from, String until) {
		return Positions.growth(terms, rates, d(from), d(until));
	}

	// ---- growth

	@Test
	void isNothingWithoutTerms() {
		assertThat(growth(null, cdi(WEEK), "2026-01-01", "2026-12-31")).isEqualTo(1);
	}

	@Test
	void isNothingOnTheDayOfTheDepositOrBefore() {
		Rates all = new Rates(WEEK, WEEK, List.of(rate("2026-12-01", 0.01)), WEEK);
		for (IndexKind index : IndexKind.values()) {
			assertThat(growth(terms(index, 0.1), all, "2026-12-08", "2026-12-08")).isEqualTo(1);
			assertThat(growth(terms(index, 0.1), all, "2026-12-08", "2026-12-07")).isEqualTo(1);
		}
	}

	@Test
	void compoundsTheCdiOfEachBusinessDayFromTheDepositToTheEve() {
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-07", "2026-12-08")).isCloseTo(1.0005, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-07", "2026-12-10")).isCloseTo(1.0005 * 1.0006 * 1.0007, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-09", "2026-12-11")).isCloseTo(1.0007 * 1.0008, within(TOLERANCE));
	}

	@Test
	void appliesTheShareToEachDayNotToTheTotal() {
		assertThat(growth(terms(IndexKind.CDI, 1.1), cdi(WEEK), "2026-12-07", "2026-12-10")).isCloseTo(1.00055 * 1.00066 * 1.00077, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI, 0.9), cdi(WEEK), "2026-12-07", "2026-12-09")).isCloseTo(1.00045 * 1.00054, within(TOLERANCE));
	}

	@Test
	void repeatsTheLastRateOnTheDaysNotPublishedYet() {
		// Thursday and Friday published; Monday 14 and Tuesday 15 not.
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-10", "2026-12-16")).isCloseTo(1.0008 * 1.0009 * Math.pow(1.0009, 2), within(TOLERANCE));
		// Nothing published since the deposit.
		assertThat(growth(terms(IndexKind.CDI, 1.1), cdi(WEEK), "2026-12-14", "2026-12-16")).isCloseTo(Math.pow(1.00099, 2), within(TOLERANCE));
	}

	@Test
	void takesTheFirstRateForTheDaysBeforeIt() {
		// Thursday 3 and Friday 4, then Monday 7.
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-03", "2026-12-08")).isCloseTo(Math.pow(1.0005, 3), within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-03", "2026-12-04")).isCloseTo(1.0005, within(TOLERANCE));
	}

	@Test
	void uses1365PercentAYearWhenThereAreNoRatesAtAll() {
		assertThat(growth(terms(IndexKind.CDI), Rates.NONE, "2026-12-07", "2026-12-10")).isCloseTo(Math.pow(1.1365, 3.0 / 252), within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI, 1.1), Rates.NONE, "2026-12-07", "2026-12-10")).isCloseTo(Math.pow(1 + DEFAULT_DAILY * 1.1, 3), within(TOLERANCE));
	}

	@Test
	void doesNotYieldOnTheWeekend() {
		double friday = growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-11", "2026-12-12");
		assertThat(friday).isCloseTo(1.0009, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-11", "2026-12-14")).isEqualTo(friday);
		assertThat(growth(terms(IndexKind.CDI), cdi(WEEK), "2026-12-12", "2026-12-14")).isEqualTo(1);
	}

	@Test
	void followsTheSelicByItsOwnRates() {
		List<Rate> half = WEEK.stream().map(r -> new Rate(r.date(), 0.5)).toList();
		Rates both = new Rates(half, WEEK, List.of(), List.of());
		assertThat(growth(terms(IndexKind.SELIC), both, "2026-12-07", "2026-12-09")).isCloseTo(1.0005 * 1.0006, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.SELIC), Rates.NONE, "2026-12-07", "2026-12-09")).isCloseTo(Math.pow(1.1365, 2.0 / 252), within(TOLERANCE));
	}

	@Test
	void givesTheWholePrefixedRateIn252BusinessDays() {
		// 2026 has 261 weekdays and 12 holidays on them: 249. Then January 4, 5 and 6 of 2027.
		assertThat(growth(terms(IndexKind.PREFIXED, 0.12), Rates.NONE, "2026-01-01", "2027-01-01")).isCloseTo(Math.pow(1.12, 249.0 / 252), within(TOLERANCE));
		assertThat(growth(terms(IndexKind.PREFIXED, 0.12), Rates.NONE, "2026-01-01", "2027-01-07")).isCloseTo(1.12, within(TOLERANCE));
	}

	@Test
	void countsASingleBusinessDayAcrossWeekendsAndHolidays() {
		String[][] spans = {{"2026-12-11", "2026-12-14"}, {"2026-12-24", "2026-12-28"}, {"2026-02-13", "2026-02-18"}, {"2026-04-02", "2026-04-06"},
			{"2026-06-03", "2026-06-05"}};
		for (String[] span : spans) {
			assertThat(growth(terms(IndexKind.PREFIXED, 0.12), Rates.NONE, span[0], span[1])).isCloseTo(Math.pow(1.12, 1.0 / 252), within(TOLERANCE));
		}
	}

	@Test
	void countsNovember20AsABusinessDayBefore2024() {
		// Friday 17 and Monday 20.
		assertThat(growth(terms(IndexKind.PREFIXED, 0.12), Rates.NONE, "2023-11-17", "2023-11-21")).isCloseTo(Math.pow(1.12, 2.0 / 252), within(TOLERANCE));
	}

	private static final List<Rate> IPCA = List.of(rate("2026-09-01", 0.005), rate("2026-10-01", 0.004));

	private static Rates ipca(List<Rate> ipca) {
		return new Rates(List.of(), List.of(), ipca, List.of());
	}

	@Test
	void takesEachIpcaMonthInProportionToItsDays() {
		// 15 of the 30 days of September and 10 of the 31 of October.
		assertThat(growth(terms(IndexKind.IPCA, 0), ipca(IPCA), "2026-09-16", "2026-10-11")).isCloseTo(Math.pow(1.005, 15.0 / 30) * Math.pow(1.004, 10.0 / 31),
			within(TOLERANCE));
		assertThat(growth(terms(IndexKind.IPCA, 0), ipca(IPCA), "2026-09-01", "2026-11-01")).isCloseTo(1.005 * 1.004, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.IPCA, 0), ipca(IPCA), "2026-09-10", "2026-09-13")).isCloseTo(Math.pow(1.005, 3.0 / 30), within(TOLERANCE));
	}

	@Test
	void addsTheRateAboveInflationOverTheBusinessDays() {
		// September 16-18, 21-25 and 28-30, then October 1, 2 and 5-9: 18 days.
		assertThat(growth(terms(IndexKind.IPCA, 0.06), ipca(IPCA), "2026-09-16", "2026-10-11"))
			.isCloseTo(Math.pow(1.005, 15.0 / 30) * Math.pow(1.004, 10.0 / 31) * Math.pow(1.06, 18.0 / 252), within(TOLERANCE));
	}

	@Test
	void repeatsTheLastIpcaMonthWhileTheNextOnesAreNotPublishedAndIsOnlyTheRateAboveWhenNoneIsKnown() {
		assertThat(growth(terms(IndexKind.IPCA, 0), ipca(IPCA), "2026-10-01", "2026-12-16")).isCloseTo(1.004 * 1.004 * Math.pow(1.004, 15.0 / 31),
			within(TOLERANCE));
		assertThat(growth(terms(IndexKind.IPCA, 0.06), Rates.NONE, "2026-12-07", "2026-12-10")).isCloseTo(Math.pow(1.06, 3.0 / 252), within(TOLERANCE));
	}

	private static final List<Rate> SAVINGS = List.of(rate("2026-01-10", 0.006), rate("2026-02-01", 0.007), rate("2026-02-10", 0.0055), rate("2026-03-01", 0.0065));

	private static Rates savings(List<Rate> savings) {
		return new Rates(List.of(), List.of(), List.of(), savings);
	}

	@Test
	void yieldsPoupancaOnlyOnTheDayOfTheDepositWithTheRateOfTheAnniversaryBefore() {
		java.util.function.Function<String, Double> at = until -> growth(terms(IndexKind.SAVINGS), savings(SAVINGS), "2026-01-10", until);
		assertThat(at.apply("2026-02-09")).isEqualTo(1);
		assertThat(at.apply("2026-02-10")).isCloseTo(1.006, within(TOLERANCE));
		assertThat(at.apply("2026-03-09")).isCloseTo(1.006, within(TOLERANCE));
		assertThat(at.apply("2026-03-10")).isCloseTo(1.006 * 1.0055, within(TOLERANCE));
		// March 10 is not published: the last rate is used.
		assertThat(at.apply("2026-04-10")).isCloseTo(1.006 * 1.0055 * 1.0065, within(TOLERANCE));
	}

	@Test
	void countsADepositFromThe29thOnFromThe1stOfTheNextMonth() {
		for (String from : List.of("2026-01-29", "2026-01-30", "2026-01-31")) {
			java.util.function.Function<String, Double> at = until -> growth(terms(IndexKind.SAVINGS), savings(SAVINGS), from, until);
			assertThat(at.apply("2026-02-28")).isEqualTo(1);
			assertThat(at.apply("2026-03-01")).isCloseTo(1.007, within(TOLERANCE));
			assertThat(at.apply("2026-03-31")).isCloseTo(1.007, within(TOLERANCE));
			assertThat(at.apply("2026-04-01")).isCloseTo(1.007 * 1.0065, within(TOLERANCE));
		}
	}

	@Test
	void countsThe28thFromThe28thTurnsTheYearAndIsHalfAPercentAMonthWithNoRates() {
		assertThat(growth(terms(IndexKind.SAVINGS), Rates.NONE, "2026-01-28", "2026-02-27")).isEqualTo(1);
		assertThat(growth(terms(IndexKind.SAVINGS), Rates.NONE, "2026-01-28", "2026-02-28")).isCloseTo(1.005, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.SAVINGS), Rates.NONE, "2026-12-31", "2027-01-31")).isEqualTo(1);
		assertThat(growth(terms(IndexKind.SAVINGS), Rates.NONE, "2026-12-31", "2027-02-01")).isCloseTo(1.005, within(TOLERANCE));
		assertThat(growth(terms(IndexKind.SAVINGS), Rates.NONE, "2025-12-14", "2026-12-14")).isCloseTo(Math.pow(1.005, 12), within(TOLERANCE));
	}

	@Test
	void stopsTheYieldOnTheMaturityAndNeverYieldsWhenAlreadyDueAtTheDeposit() {
		Rates cdi = cdi(WEEK);
		java.util.function.Function<String, Double> until = date -> growth(terms(IndexKind.CDI, 1, "2026-12-09"), cdi, "2026-12-07", date);
		assertThat(until.apply("2026-12-08")).isCloseTo(1.0005, within(TOLERANCE));
		assertThat(until.apply("2026-12-09")).isCloseTo(1.0005 * 1.0006, within(TOLERANCE));
		assertThat(until.apply("2027-12-09")).isEqualTo(until.apply("2026-12-09"));
		assertThat(growth(terms(IndexKind.PREFIXED, 0.1, "2026-12-07"), Rates.NONE, "2026-12-07", "2027-12-07")).isEqualTo(1);
		assertThat(growth(terms(IndexKind.PREFIXED, 0.1, "2026-12-01"), Rates.NONE, "2026-12-07", "2027-12-07")).isEqualTo(1);
	}

	// ---- positionOf

	private static Move buy(String date, long cents, Double quantity) {
		return Move.of(MoveKind.BUY, d(date), quantity, cents);
	}

	private static Move buy(String date, long cents) {
		return buy(date, cents, null);
	}

	private static Move sell(String date, long cents, Double quantity) {
		return Move.of(MoveKind.SELL, d(date), quantity, cents);
	}

	private static Move sell(String date, long cents) {
		return sell(date, cents, null);
	}

	private static Move sellClosing(String date, long cents) {
		return new Move(MoveKind.SELL, d(date), null, cents, true, null);
	}

	private static Move fixedSell(String date, long cents, Double quantity, long costOut) {
		return new Move(MoveKind.SELL, d(date), quantity, cents, false, costOut);
	}

	private static Move dividend(String date, long cents) {
		return Move.of(MoveKind.DIVIDEND, d(date), null, cents);
	}

	private static Move worth(String date, long cents) {
		return Move.of(MoveKind.VALUE, d(date), null, cents);
	}

	private static Position stock(List<Move> moves) {
		return stock(moves, END, AssetClass.STOCK);
	}

	private static Position stock(List<Move> moves, LocalDate until, AssetClass assetClass) {
		return Positions.positionOf(assetClass, null, moves, Rates.NONE, until);
	}

	private static void assertPosition(Position p, double quantity, long cost, Long value, long realized, long dividends, boolean closed) {
		assertThat(p.quantity()).isEqualTo(quantity);
		assertThat(p.costCents()).isEqualTo(cost);
		assertThat(p.valueCents()).isEqualTo(value);
		assertThat(p.realizedCents()).isEqualTo(realized);
		assertThat(p.dividendsCents()).isEqualTo(dividends);
		assertThat(p.closed()).isEqualTo(closed);
	}

	private static void assertFailure(List<Move> moves, PositionFailure.Reason reason) {
		assertThatThrownBy(() -> stock(moves)).isInstanceOfSatisfying(PositionFailure.class, e -> assertThat(e.reason()).isEqualTo(reason));
	}

	@Test
	void isEmptyWithNoMoves() {
		assertPosition(stock(List.of()), 0, 0, null, 0, 0, true);
	}

	@Test
	void averagesThePriceOfSeveralBuys() {
		// 100 at R$ 30,00 and 50 at R$ 36,00: 150 at R$ 32,00.
		Position p = stock(List.of(buy("2026-12-01", 300000, 100.0), buy("2026-12-02", 180000, 50.0)));

		assertPosition(p, 150, 480000, null, 0, 0, false);
		assertThat(p.costCents() / p.quantity()).isEqualTo(3200);
	}

	@Test
	void takesOutTheAverageCostOnAPartialSellAndKeepsTheAveragePrice() {
		Position p = stock(List.of(buy("2026-12-01", 300000, 100.0), buy("2026-12-02", 180000, 50.0), sell("2026-12-03", 210000, 60.0)));

		// 60 at R$ 32,00 cost R$ 1.920,00.
		assertPosition(p, 90, 288000, null, 18000, 0, false);
		assertThat(p.gains()).isEqualTo(Map.of(2, 18000L));
		assertThat(p.costCents() / p.quantity()).isEqualTo(3200);
	}

	@Test
	void realizesALoss() {
		assertPosition(stock(List.of(buy("2026-12-01", 300000, 100.0), sell("2026-12-03", 100000, 40.0))), 60, 180000, null, -20000, 0, false);
	}

	@Test
	void leavesNoCostBehindWhenEverythingIsSoldInPiecesThatDoNotDivide() {
		// 3 for R$ 100,00: R$ 33,33, then half of R$ 66,67, then the rest.
		Position p = stock(List.of(buy("2026-12-01", 10000, 3.0), sell("2026-12-02", 4000, 1.0), sell("2026-12-03", 4000, 1.0), sell("2026-12-04", 4000, 1.0)));

		assertPosition(p, 0, 0, null, 2000, 0, true);
		assertThat(p.gains().get(1)).isEqualTo(667);
		assertThat(p.gains().values().stream().mapToLong(Long::longValue).sum()).isEqualTo(2000);
	}

	@Test
	void refusesToSellMoreThanThereIs() {
		assertFailure(List.of(buy("2026-12-01", 300000, 100.0), sell("2026-12-02", 310000, 101.0)), PositionFailure.Reason.MORE_THAN_HELD);
		assertFailure(List.of(buy("2026-12-01", 100, 1.0), sell("2026-12-02", 100, 0.6), sell("2026-12-03", 100, 0.5)), PositionFailure.Reason.MORE_THAN_HELD);
	}

	@Test
	void refusesToSellBeforeBuyingOrAfterEverythingIsGone() {
		assertFailure(List.of(sell("2026-12-01", 1000, 1.0), buy("2026-12-02", 1000, 1.0)), PositionFailure.Reason.NOTHING_HELD);
		assertFailure(List.of(buy("2026-12-01", 1000, 1.0), sell("2026-12-02", 1000, 1.0), sell("2026-12-03", 1000, 1.0)), PositionFailure.Reason.NOTHING_HELD);
	}

	@Test
	void followsTheOrderOfTheListOnTheSameDay() {
		assertPosition(stock(List.of(buy("2026-12-01", 1000, 1.0), sell("2026-12-01", 1500, 1.0))), 0, 0, null, 500, 0, true);
		assertFailure(List.of(sell("2026-12-01", 1500, 1.0), buy("2026-12-01", 1000, 1.0)), PositionFailure.Reason.NOTHING_HELD);
		// Buying at R$ 20,00 after the sell does not change what the sell cost.
		assertPosition(stock(List.of(buy("2026-12-01", 2000, 2.0), sell("2026-12-01", 1500, 1.0), buy("2026-12-01", 2000, 1.0))), 2, 3000, null, 500, 0, false);
	}

	@Test
	void keeps8DecimalsOfACoin() {
		List<Move> coin = List.of(buy("2026-12-01", 600000, 0.12345678), buy("2026-12-02", 1, 0.00000001));
		assertThat(stock(coin, END, AssetClass.CRYPTO).quantity()).isEqualTo(0.12345679);

		List<Move> all = new ArrayList<>(coin);
		all.add(sell("2026-12-03", 700000, 0.12345679));
		assertPosition(stock(all, END, AssetClass.CRYPTO), 0, 0, null, 99999, 0, true);

		List<Move> most = new ArrayList<>(coin);
		most.add(sell("2026-12-03", 700000, 0.12345678));
		Position left = stock(most, END, AssetClass.CRYPTO);
		assertThat(left.quantity()).isEqualTo(0.00000001);
		assertThat(left.closed()).isFalse();
	}

	@Test
	void doesNotLeaveDustFromAddingFractions() {
		assertPosition(stock(List.of(buy("2026-12-01", 100, 0.1), buy("2026-12-01", 200, 0.2), sell("2026-12-02", 330, 0.3)), END, AssetClass.CRYPTO), 0, 0,
			null, 30, 0, true);
		assertThat(Positions.roundQuantity(0.1 + 0.2)).isEqualTo(0.3);
		assertThat(Positions.roundQuantity(0.000000004)).isEqualTo(0);
	}

	@Test
	void addsDividendsWithoutTouchingTheCostOrTheGain() {
		assertPosition(stock(List.of(buy("2026-12-01", 300000, 100.0), dividend("2026-12-02", 1234), dividend("2026-12-03", 66))), 100, 300000, null, 0, 1300, false);
	}

	@Test
	void startsANewAveragePriceWhenBoughtAgainAfterClosing() {
		assertPosition(stock(List.of(buy("2026-12-01", 300000, 100.0), sell("2026-12-02", 350000, 100.0), buy("2026-12-03", 80000, 20.0))), 20, 80000, null,
			50000, 0, false);
	}

	@Test
	void leavesOutTheMovesAfterTheDateAskedKeepingTheOthersByTheirPlaceInTheList() {
		List<Move> moves = List.of(buy("2026-12-01", 1000, 1.0), dividend("2026-12-02", 10), buy("2026-12-03", 3000, 1.0), sell("2026-12-04", 2500, 1.0));

		assertPosition(stock(moves, d("2026-12-01"), AssetClass.STOCK), 1, 1000, null, 0, 0, false);
		assertPosition(stock(moves, d("2026-12-03"), AssetClass.STOCK), 2, 4000, null, 0, 10, false);
		assertThat(stock(moves).gains()).isEqualTo(Map.of(3, 500L));
	}

	// ---- renda fixa

	/** 10% on the first day and nothing after, so every value is a round number. */
	private static final List<Rate> TEN = List.of(rate("2026-12-07", 0.1), rate("2026-12-08", 0));

	private static Position fixed(List<Move> moves) {
		return fixed(moves, "2026-12-31");
	}

	private static Position fixed(List<Move> moves, String until) {
		return Positions.positionOf(AssetClass.FIXED, terms(IndexKind.CDI), moves, cdi(TEN), d(until));
	}

	@Test
	void growsEachDepositFromItsOwnDay() {
		List<Move> moves = List.of(buy("2026-12-07", 100000), buy("2026-12-08", 50000));

		assertPosition(fixed(moves, "2026-12-07"), 0, 100000, 100000L, 0, 0, false);
		assertPosition(fixed(moves), 0, 150000, 160000L, 0, 0, false);
	}

	@Test
	void takesTheCostOutInProportionOnAPartialRedemption() {
		// Half of R$ 1.100,00 is half of the R$ 1.000,00 put in.
		Position p = fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 55000)));
		assertPosition(p, 0, 50000, 55000L, 5000, 0, false);
		assertThat(p.gains()).isEqualTo(Map.of(1, 5000L));
		// A quarter of R$ 1.600,00, over two deposits.
		assertPosition(fixed(List.of(buy("2026-12-07", 100000), buy("2026-12-08", 50000), sell("2026-12-09", 40000))), 0, 112500, 120000L, 2500, 0, false);
	}

	@Test
	void keepsGrowingOnlyOnWhatIsLeft() {
		List<Rate> later = new ArrayList<>(TEN);
		later.add(rate("2026-12-09", 0.2));
		later.add(rate("2026-12-10", 0));
		Position p = Positions.positionOf(AssetClass.FIXED, terms(IndexKind.CDI), List.of(buy("2026-12-07", 100000), sell("2026-12-08", 55000)), cdi(later), END);

		assertThat(p.costCents()).isEqualTo(50000);
		assertThat(p.valueCents()).isEqualTo(66000);
	}

	@Test
	void keepsTheQuantityAt0AfterAPartialRedemption() {
		assertThat(fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 55000))).quantity()).isZero();
		assertThat(Positions.positionOf(AssetClass.FUND, null, List.of(buy("2026-12-07", 100000), sell("2026-12-08", 40000)), Rates.NONE, END).quantity()).isZero();
	}

	@Test
	void closesWhenMoreThanTheEstimateIsRedeemedOrWhenTheSellSaysSo() {
		assertPosition(fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 120000))), 0, 0, 0L, 20000, 0, true);
		assertPosition(fixed(List.of(buy("2026-12-07", 100000), sellClosing("2026-12-08", 107000))), 0, 0, 0L, 7000, 0, true);
		Position open = fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 107000)));
		assertThat(open.valueCents()).isEqualTo(3000);
		assertThat(open.closed()).isFalse();
	}

	@Test
	void closesWhenExactlyTheValueShownIsRedeemed() {
		// R$ 1.000,00 at 10% is shown as R$ 1.100,00; in floating point it is a hair above it.
		assertPosition(fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 110000))), 0, 0, 0L, 10000, 0, true);
	}

	@Test
	void canBeRedeemedOnTheDayOfTheDeposit() {
		Position p = fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-07", 100000)));

		assertThat(p.realizedCents()).isZero();
		assertThat(p.closed()).isTrue();
	}

	@Test
	void goesOnFromAValueInformedByHand() {
		assertPosition(fixed(List.of(buy("2026-12-01", 80000), worth("2026-12-07", 90000))), 0, 80000, 99000L, 0, 0, false);
	}

	@Test
	void startsAgainAfterClosing() {
		assertPosition(fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 115000), buy("2026-12-09", 70000))), 0, 70000, 70000L, 15000, 0, false);
	}

	@Test
	void refusesToRedeemBeforeTheDepositOrAfterClosing() {
		assertThatThrownBy(() -> fixed(List.of(sell("2026-12-07", 100), buy("2026-12-07", 100)))).isInstanceOfSatisfying(PositionFailure.class,
			e -> assertThat(e.reason()).isEqualTo(PositionFailure.Reason.NOTHING_HELD));
		assertThatThrownBy(() -> fixed(List.of(buy("2026-12-07", 100000), sell("2026-12-08", 120000), sell("2026-12-09", 1)))).isInstanceOf(PositionFailure.class)
			.hasMessage("NOTHING_HELD");
	}

	// ---- the cost of a sell fixed

	@Test
	void takesOutTheCostOfTheNoteInsteadOfWorkingItOut() {
		// The average would take out R$ 1.200,00.
		Position p = stock(List.of(buy("2026-12-01", 300000, 100.0), fixedSell("2026-12-03", 140000, 40.0, 100000)));

		assertPosition(p, 60, 200000, null, 40000, 0, false);
		assertThat(p.gains()).isEqualTo(Map.of(1, 40000L));
	}

	@Test
	void keepsTheGainOfARedemptionWhenTheRatesChange() {
		List<Move> moves = List.of(buy("2026-12-07", 100000), fixedSell("2026-12-08", 55000, null, 50000));
		java.util.function.Function<Double, Position> at = value -> Positions.positionOf(AssetClass.FIXED, terms(IndexKind.CDI), moves,
			cdi(List.of(rate("2026-12-07", value), rate("2026-12-08", 0))), END);

		assertPosition(at.apply(0.1), 0, 50000, 55000L, 5000, 0, false);
		assertThat(at.apply(0.2).costCents()).isEqualTo(50000);
		assertThat(at.apply(0.2).realizedCents()).isEqualTo(5000);
		assertPosition(at.apply(0.0), 0, 50000, 45000L, 5000, 0, false);
		// R$ 1.050,00 of R$ 1.100,00 redeemed; revised to R$ 1.000,00 nothing is left, yet the gain stays and so does the cost the
		// account still holds: the position stays open with a loss, so the account and the portfolio keep telling the same story.
		List<Move> most = List.of(buy("2026-12-07", 100000), fixedSell("2026-12-08", 105000, null, 95455));
		assertPosition(Positions.positionOf(AssetClass.FIXED, terms(IndexKind.CDI), most, cdi(List.of(rate("2026-12-07", 0))), END), 0, 4545, 0L, 9545, 0, false);
	}

	@Test
	void neverThrowsForASellWhoseCostIsFixed() {
		List<Move> moves = List.of(buy("2026-12-07", 100000), fixedSell("2026-12-08", 100000, null, 99000), fixedSell("2026-12-09", 1000, null, 1000));

		assertPosition(Positions.positionOf(AssetClass.FIXED, terms(IndexKind.CDI), moves, Rates.NONE, END), 0, 0, 0L, 1000, 0, true);
		assertThat(stock(List.of(buy("2026-12-01", 1000, 1.0), fixedSell("2026-12-02", 3000, 2.0, 1000))).costCents()).isZero();
	}

	@Test
	void closesWhenTheFixedCostTakesAllThatIsLeft() {
		assertPosition(stock(List.of(buy("2026-12-01", 3000, 3.0), fixedSell("2026-12-02", 1000, 1.0, 3000))), 0, 0, null, -2000, 0, true);
	}

	// ---- funds

	private static Position fund(List<Move> moves, String until) {
		return Positions.positionOf(AssetClass.FUND, null, moves, Rates.NONE, d(until));
	}

	@Test
	void isWorthWhatWasPutInUntilAValueIsInformed() {
		assertPosition(fund(List.of(buy("2026-01-05", 100000)), "2026-12-31"), 0, 100000, 100000L, 0, 0, false);
		List<Move> valued = List.of(buy("2026-01-05", 100000), worth("2026-06-01", 120000));
		assertThat(fund(valued, "2026-05-31").valueCents()).isEqualTo(100000);
		assertPosition(fund(valued, "2026-12-31"), 0, 100000, 120000L, 0, 0, false);
	}

	@Test
	void addsBuysAndTakesSellsFromTheValueInformed() {
		List<Move> moves = new ArrayList<>(List.of(buy("2026-01-05", 100000), worth("2026-06-01", 120000), buy("2026-07-01", 30000)));
		assertPosition(fund(moves, "2026-12-31"), 0, 130000, 150000L, 0, 0, false);
		// Half of it.
		moves.add(sell("2026-08-01", 75000));
		assertPosition(fund(moves, "2026-12-31"), 0, 65000, 75000L, 10000, 0, false);
		// A newer value replaces what was there, not what was paid.
		moves.add(worth("2026-09-01", 60000));
		assertPosition(fund(moves, "2026-12-31"), 0, 65000, 60000L, 10000, 0, false);
	}

	// ---- symbols

	@Test
	void recognizesSymbols() {
		for (String symbol : List.of("PETR4", "BTC", "B3SA3", "1INCH")) {
			assertThat(Positions.isSymbol(symbol)).as(symbol).isTrue();
		}
		for (String symbol : List.of("", "petr4", "PETR4.SA", "BTC-USD", "../X", "ABCDEFGHIJKLMNOP")) {
			assertThat(Positions.isSymbol(symbol)).as(symbol).isFalse();
		}
		assertThat(Positions.isSymbol(null)).isFalse();
	}

}
