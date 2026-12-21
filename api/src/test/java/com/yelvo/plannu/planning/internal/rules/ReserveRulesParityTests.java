package com.yelvo.plannu.planning.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.planning.DailyChange;
import com.yelvo.plannu.planning.internal.dto.YieldKind;
import com.yelvo.plannu.planning.internal.rules.Milestones.Milestone;
import com.yelvo.plannu.planning.internal.rules.Milestones.State;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BiPredicate;
import java.util.stream.LongStream;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;

/**
 * Same inputs and expected outputs as the milestone, business day and yield cases of web/test/reserve.test.ts: proof
 * that the Java port of the pure rules behaves like the TypeScript original.
 */
class ReserveRulesParityTests {

	private static long reais(long value) {
		return value * 100;
	}

	private static List<Long> reais(long... values) {
		return LongStream.of(values).map(ReserveRulesParityTests::reais).boxed().toList();
	}

	private static LocalDate d(String iso) {
		return LocalDate.parse(iso);
	}

	// describe("defaultMilestones")
	@Test
	void buildsTheStepsOfAReserve() {
		assertThat(Milestones.defaultSteps(reais(25000))).isEqualTo(reais(500, 1000, 2000, 3000, 5000, 7500, 10000, 12500, 15000, 17500, 20000, 22500, 25000));
		assertThat(Milestones.defaultSteps(reais(60000))).isEqualTo(reais(500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 35000, 40000, 45000, 50000, 55000, 60000));
		assertThat(Milestones.defaultSteps(reais(1000))).isEqualTo(reais(100, 200, 300, 400, 500, 600, 700, 800, 900, 1000));
		assertThat(Milestones.defaultSteps(reais(100))).isEqualTo(reais(10, 20, 30, 40, 50, 60, 70, 80, 90, 100));
	}

	@Test
	void usesTheTargetAloneWhenItIsTooSmallToSplit() {
		assertThat(Milestones.defaultSteps(reais(100) - 1)).containsExactly(reais(100) - 1);
		assertThat(Milestones.defaultSteps(1)).containsExactly(1L);
	}

	@Test
	void hasNoStepsWithoutATarget() {
		assertThat(Milestones.defaultSteps(0)).isEmpty();
		assertThat(Milestones.defaultSteps(-reais(100))).isEmpty();
	}

	@Test
	void skipsAStepThatSitsRightBelowTheTarget() {
		assertThat(last(Milestones.defaultSteps(reais(10400)), 3)).isEqualTo(reais(8000, 9000, 10400));
		assertThat(last(Milestones.defaultSteps(reais(10500)), 3)).isEqualTo(reais(9000, 10000, 10500));
	}

	/** Every cent up to 300,00, then about 0,3% apart up to 50 million, which lands on odd values too. */
	private static List<Long> targets() {
		List<Long> targets = new ArrayList<>(LongStream.rangeClosed(1, 30000).boxed().toList());
		for (long target = 30001; target <= reais(50_000_000); target = (long) Math.ceil(target * 1.003)) {
			targets.add(target);
		}
		for (long target = 500; target <= 1_000_000; target += 500) {
			targets.add(reais(target));
		}
		return targets;
	}

	private static List<Long> breaking(BiPredicate<List<Long>, Long> rule, List<Long> targets) {
		return targets.stream().filter(target -> !rule.test(Milestones.defaultSteps(target), target)).limit(5).toList();
	}

	/** Size of each step, as a share of the target. */
	private static List<Double> jumps(List<Long> steps, long target) {
		List<Double> jumps = new ArrayList<>();
		for (int i = 0; i < steps.size(); i++) {
			jumps.add((steps.get(i) - (i == 0 ? 0 : steps.get(i - 1))) / (double) target);
		}
		return jumps;
	}

	@Test
	void alwaysGoesUpInWholePositiveCentsAndEndsAtTheTarget() {
		assertThat(breaking((steps, target) -> {
			if (!steps.get(steps.size() - 1).equals(target)) {
				return false;
			}
			for (int i = 0; i < steps.size(); i++) {
				if (steps.get(i) <= (i == 0 ? 0 : steps.get(i - 1))) {
					return false;
				}
			}
			return true;
		}, targets())).isEmpty();
	}

	@Test
	void neverAsksForABigJump() {
		List<Long> splittable = targets().stream().filter(target -> target >= reais(100)).toList();

		assertThat(breaking((steps, target) -> jumps(steps, target).subList(0, steps.size() - 1).stream()
			.allMatch(jump -> jump <= (target > reais(1_000_000) ? 0.2 : 0.12)), splittable)).isEmpty();
		// The last one is longer when the step right below the target was skipped. Above a million the steps widen to stay few.
		assertThat(breaking((steps, target) -> jumps(steps, target).get(steps.size() - 1) <= (target > reais(1_000_000) ? 0.2 : 0.15),
			splittable)).isEmpty();
	}

	@Test
	void fitsInTheStepsAPlanCanHave() {
		assertThat(breaking((steps, target) -> steps.size() <= Milestones.MAX, targets())).isEmpty();
	}

	// describe("milestones")
	private static final long[] CUSTOM = {reais(1000), reais(2000)};

	private static List<State> states(long current) {
		return Milestones.of(CUSTOM, reais(3000), current).stream().map(Milestone::state).toList();
	}

	@Test
	void sortsCustomStepsDropsRepeatedAndOutOfRangeOnesAndAddsTheTarget() {
		assertThat(Milestones.normalize(new long[] {5000, 1000, 5000, 0, -10, 10000, 20000}, 10000)).containsExactly(1000L, 5000L, 10000L);
	}

	@Test
	void reachesAStepExactlyAtItsValueNotOneCentBefore() {
		assertThat(states(0)).containsExactly(State.CURRENT, State.LOCKED, State.LOCKED);
		assertThat(states(reais(1000) - 1)).containsExactly(State.CURRENT, State.LOCKED, State.LOCKED);
		assertThat(states(reais(1000))).containsExactly(State.REACHED, State.CURRENT, State.LOCKED);
		assertThat(states(reais(3000) - 1)).containsExactly(State.REACHED, State.REACHED, State.CURRENT);
		assertThat(states(reais(3000))).containsExactly(State.REACHED, State.REACHED, State.REACHED);
		assertThat(states(reais(9000))).containsExactly(State.REACHED, State.REACHED, State.REACHED);
	}

	@Test
	void usesTheGeneratedStepsWhenThereAreNoCustomOnes() {
		assertThat(Milestones.of(null, reais(1000), reais(250)).subList(0, 4)).containsExactly(
			new Milestone(reais(100), State.REACHED), new Milestone(reais(200), State.REACHED),
			new Milestone(reais(300), State.CURRENT), new Milestone(reais(400), State.LOCKED));
	}

	@Test
	void findsTheHighestStepReached() {
		assertThat(Milestones.reached(Milestones.of(CUSTOM, reais(3000), reais(1000) - 1))).isZero();
		assertThat(Milestones.reached(Milestones.of(CUSTOM, reais(3000), reais(2500)))).isEqualTo(reais(2000));
	}

	// describe("isBusinessDay")
	@Test
	void closesOnWeekendsAndNationalBankHolidays() {
		for (String date : List.of("2026-12-12", "2026-12-13", "2026-01-01", "2026-02-16", "2026-02-17", "2026-04-03",
			"2026-06-04", "2026-12-25", "2027-02-08")) {
			assertThat(ReserveYield.isBusinessDay(d(date))).as(date).isFalse();
		}
	}

	@Test
	void opensOnTheOtherWeekdays() {
		for (String date : List.of("2026-12-14", "2026-12-24", "2026-12-28", "2026-02-13", "2026-02-18", "2026-04-02",
			"2026-04-06", "2026-06-03", "2026-06-05")) {
			assertThat(ReserveYield.isBusinessDay(d(date))).as(date).isTrue();
		}
	}

	@Test
	void closesOnTheDayOfBlackConsciousnessOnlyFrom2024() {
		assertThat(ReserveYield.isBusinessDay(d("2023-11-20"))).isTrue();
		assertThat(ReserveYield.isBusinessDay(d("2024-11-20"))).isFalse();
	}

	// describe("annualYield")
	private static double annual(YieldKind kind, double share) {
		return ReserveYield.annual(kind, share, 0.1365, 0.09);
	}

	@Test
	void appliesTheCdiShareToTheDailyRate() {
		assertThat(annual(YieldKind.CDI, 1)).isCloseTo(0.1365, Offset.offset(1e-10));
		assertThat(annual(YieldKind.CDI, 0)).isZero();
		assertThat(annual(YieldKind.CDI, 1.1)).isCloseTo(Math.pow(1 + 0.00050788 * 1.1, 252) - 1, Offset.offset(1e-4));
	}

	@Test
	void usesHalfAPercentAMonthForTheSavingsAccount() {
		assertThat(annual(YieldKind.SAVINGS, 1)).isCloseTo(0.0616778, Offset.offset(1e-7));
	}

	@Test
	void usesTheRateOfTheUserAsItIsAndZeroForMoneyThatDoesNotYield() {
		assertThat(annual(YieldKind.FIXED, 1)).isEqualTo(0.09);
		assertThat(annual(YieldKind.NONE, 1)).isZero();
	}

	@Test
	void earnsTheWholeYearOverTwoHundredFiftyTwoBusinessDays() {
		long[][] cases = {{0, 136500}, {1, 61678}, {2, 90000}, {3, 0}};
		YieldKind[] kinds = YieldKind.values();
		for (long[] c : cases) {
			YieldKind kind = kinds[(int) c[0]];
			long earned = ReserveYield.accrued(reais(10000), List.of(), d("2024-12-31"), d("2025-12-31"), annual(kind, 1));
			assertThat(Math.abs(earned - c[1])).as(kind.name()).isLessThanOrEqualTo(1);
		}
	}

	// describe("accrued yield")
	private static final double CDI = 0.1365;

	@Test
	void earnsTheAnnualRateOverTheBusinessDaysOf2025() {
		// 2025 has 261 weekdays and 9 bank holidays on weekdays: exactly 252 business days.
		long earned = ReserveYield.accrued(reais(10000), List.of(), d("2024-12-31"), d("2025-12-31"), CDI);
		assertThat(Math.abs(earned - reais(1365))).isLessThanOrEqualTo(1);
	}

	@Test
	void earnsOneDayOnABusinessDayAndNothingOnAWeekend() {
		// 10.000,00 x 0,050788% = 5,08
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2026-12-10"), d("2026-12-11"), CDI)).isEqualTo(508);
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2026-12-11"), d("2026-12-13"), CDI)).isZero();
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2026-12-11"), d("2026-12-14"), CDI)).isEqualTo(508);
	}

	@Test
	void startsYieldingOnADepositInTheNextBusinessDay() {
		List<DailyChange> friday = List.of(new DailyChange(d("2026-12-11"), reais(10000)));
		assertThat(ReserveYield.accrued(0, friday, d("2026-12-10"), d("2026-12-11"), CDI)).isZero();
		assertThat(ReserveYield.accrued(0, friday, d("2026-12-10"), d("2026-12-13"), CDI)).isZero();
		assertThat(ReserveYield.accrued(0, friday, d("2026-12-10"), d("2026-12-14"), CDI)).isEqualTo(508);
	}

	@Test
	void stopsYieldingOnMoneyTheDayAfterItLeaves() {
		List<DailyChange> out = List.of(new DailyChange(d("2026-12-14"), -reais(10000)));
		assertThat(ReserveYield.accrued(reais(10000), out, d("2026-12-11"), d("2026-12-14"), CDI)).isEqualTo(508);
		// What was earned keeps yielding fractions of a cent.
		assertThat(ReserveYield.accrued(reais(10000), out, d("2026-12-11"), d("2026-12-18"), CDI)).isLessThanOrEqualTo(510);
	}

	@Test
	void addsUpTheChangesOfTheSameDay() {
		List<DailyChange> changes = List.of(new DailyChange(d("2026-12-11"), reais(15000)), new DailyChange(d("2026-12-11"), -reais(5000)));
		assertThat(ReserveYield.accrued(0, changes, d("2026-12-10"), d("2026-12-14"), CDI)).isEqualTo(508);
	}

	@Test
	void earnsNothingWithoutARateOnANegativeBalanceOrBeforeTheFirstDay() {
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2025-01-01"), d("2026-01-01"), 0)).isZero();
		assertThat(ReserveYield.accrued(-reais(10000), List.of(), d("2026-12-10"), d("2026-12-18"), CDI)).isZero();
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2026-12-14"), d("2026-12-14"), CDI)).isZero();
		assertThat(ReserveYield.accrued(reais(10000), List.of(), d("2026-12-14"), d("2026-12-13"), CDI)).isZero();
	}

	private static <T> List<T> last(List<T> list, int count) {
		return list.subList(list.size() - count, list.size());
	}

}
