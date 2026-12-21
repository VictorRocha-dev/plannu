package com.yelvo.plannu.reports.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.reports.internal.dto.Granularity;
import com.yelvo.plannu.reports.internal.rules.FlowRows.Sums;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * The pure rules of web/src/domain/reports.ts and report-insights.ts, with the cases of web/test/reports.test.ts
 * ("periods", the cumulative cash flow) and report-insights.test.ts ("comparable day").
 */
class ReportRulesParityTests {

	@Test
	void namesWholeMondayToSundayWeeksButSumsOnlyTheDaysOfTheMonth() {
		List<Period> weeks = ReportPeriods.of(Granularity.WEEKLY, YearMonth.of(2026, 12));
		assertThat(weeks).extracting(Period::label).containsExactly("30 Nov à 06 Dez", "07 Dez à 13 Dez", "14 Dez à 20 Dez",
			"21 Dez à 27 Dez", "28 Dez à 03 Jan");
		assertThat(weeks.get(0).start()).isEqualTo(LocalDate.of(2026, 12, 1));
		assertThat(weeks.get(0).end()).isEqualTo(LocalDate.of(2026, 12, 6));
		assertThat(weeks.get(4).end()).isEqualTo(LocalDate.of(2026, 12, 31));
		assertThat(weeks.get(0).key()).isEqualTo("2026-11-30");
	}

	@Test
	void hasNoExtraWeekWhenTheMonthIsExactlyFourWeeks() {
		assertThat(ReportPeriods.of(Granularity.WEEKLY, YearMonth.of(2027, 2))).extracting(Period::key)
			.containsExactly("2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22");
	}

	@Test
	void coversEveryDayOfTheMonthAndTheTwelveMonthsEndingInIt() {
		List<Period> days = ReportPeriods.of(Granularity.DAILY, YearMonth.of(2028, 2));
		assertThat(days).hasSize(29);
		assertThat(days.get(0).label()).isEqualTo("01/02/2028");
		assertThat(days.get(0).shortLabel()).isEqualTo("01/02");
		List<Period> months = ReportPeriods.of(Granularity.MONTHLY, YearMonth.of(2026, 12));
		assertThat(months).hasSize(12);
		assertThat(months.get(0).key()).isEqualTo("2026-01");
		assertThat(months.get(11).key()).isEqualTo("2026-12");
		assertThat(months.get(11).label()).isEqualTo("Dezembro 2026");
		assertThat(months.get(11).shortLabel()).isEqualTo("Dez/26");
		assertThat(ReportPeriods.of(Granularity.MONTHLY, YearMonth.of(2027, 3)).get(0).key()).isEqualTo("2026-04");
		assertThat(ReportPeriods.firstMonth(months)).isEqualTo(YearMonth.of(2026, 1));
		assertThat(ReportPeriods.lastMonth(months)).isEqualTo(YearMonth.of(2026, 12));
	}

	@Test
	void sumsTheWholeMonthInOneRowInTheCumulativeView() {
		List<Period> periods = ReportPeriods.of(Granularity.CUMULATIVE, YearMonth.of(2026, 12));
		assertThat(FlowRows.of(periods, List.of(new Sums(100, -30, 0)), 10))
			.containsExactly(new FlowRows.Row("2026-12", "Dez de 2026", 100, -30, 70, 80));
	}

	@Test
	void letsAdjustmentsChangeOnlyTheBalance() {
		List<Period> periods = ReportPeriods.of(Granularity.WEEKLY, YearMonth.of(2026, 12));
		List<Sums> sums = List.of(new Sums(0, -100, -71), Sums.NONE, new Sums(50, 0, 0), Sums.NONE, Sums.NONE);
		assertThat(FlowRows.of(periods, sums, 0)).extracting(FlowRows.Row::balance).containsExactly(-171L, -171L, -121L, -121L, -121L);
		assertThat(FlowRows.of(periods, sums, 0).get(0).result()).isEqualTo(-100);
	}

	@ParameterizedTest(name = "{0}")
	@CsvSource(value = {
		"the current month,2026-12,2026-12-12,12",
		"its last day,2027-02,2027-02-28,",
		"the day before the last of a leap February,2028-02,2028-02-28,28",
		"a past month,2026-11,2026-12-12,",
		"a future month,2027-01,2026-12-12,"})
	void findsTheDayBothSidesStopAt(String name, String month, String today, Integer expected) {
		assertThat(Comparisons.comparableDay(YearMonth.parse(month), LocalDate.parse(today))).isEqualTo(expected);
	}

	@Test
	void dividesTheAverageByTheMonthsFromTheFirstWithRows() {
		YearMonth december = YearMonth.of(2026, 12);
		assertThat(Comparisons.averageDivisor(Set.of(), december)).isEqualTo(1);
		assertThat(Comparisons.averageDivisor(Set.of(YearMonth.of(2026, 11)), december)).isEqualTo(1);
		assertThat(Comparisons.averageDivisor(Set.of(YearMonth.of(2026, 9), YearMonth.of(2026, 11)), december)).isEqualTo(3);
		assertThat(Comparisons.averageDivisor(Set.of(YearMonth.of(2026, 6)), december)).isEqualTo(6);
		// Older than six months does not count: the caller only passes the window.
		assertThat(Comparisons.averageDivisor(Set.of(YearMonth.of(2026, 5)), december)).isEqualTo(1);
	}

	@Test
	void roundsTheMeanHalfUpAndGivesNoChangeOverANonPositiveBase() {
		assertThat(Comparisons.mean(100, 3)).isEqualTo(33);
		assertThat(Comparisons.mean(50, 3)).isEqualTo(17);
		assertThat(Comparisons.mean(5, 2)).isEqualTo(3);
		assertThat(Comparisons.mean(-5, 2)).isEqualTo(-2);
		assertThat(Comparisons.mean(-1, 3)).isZero();
		assertThat(Comparisons.compared(300, 200)).isEqualTo(new Comparisons.Compared(300, 200, 100, 0.5));
		assertThat(Comparisons.compared(40, 0).change()).isNull();
		assertThat(Comparisons.compared(70, -50).change()).isNull();
		assertThat(Comparisons.compared(300, 400).change()).isEqualTo(-0.25);
	}

	@Test
	void ordersTiesByNameInBrazilianPortuguese() {
		assertThat(Ordering.text().compare("Água", "Bola")).isNegative();
		assertThat(Ordering.text().compare("Bola", "Água")).isPositive();
		assertThat(Ordering.text().compare("aço", "Aço")).isNotZero();
		List<String> sorted = List.of("Saúde", "Água", "Comida", "big").stream().sorted(Ordering.text()).toList();
		assertThat(sorted).containsExactly("Água", "big", "Comida", "Saúde");
	}

}
