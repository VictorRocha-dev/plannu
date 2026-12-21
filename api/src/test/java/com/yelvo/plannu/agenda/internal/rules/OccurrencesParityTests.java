package com.yelvo.plannu.agenda.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRepeat;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Same inputs and expected outputs as the occurrencesBetween cases of web/test/appointments.test.ts: proof that the
 * Java port of the rule behaves like the TypeScript original.
 */
class OccurrencesParityTests {

	private static LocalDate d(String iso) {
		return LocalDate.parse(iso);
	}

	private static List<LocalDate> between(String start, AppointmentRepeat repeat, String from, String to) {
		return Occurrences.between(d(start), repeat, d(from), d(to));
	}

	private static List<LocalDate> dates(String... isos) {
		return java.util.Arrays.stream(isos).map(LocalDate::parse).toList();
	}

	@Test
	void returnsASingleAppointmentOnlyInsideTheRange() {
		assertThat(between("2026-12-18", AppointmentRepeat.NONE, "2026-12-01", "2026-12-31")).isEqualTo(dates("2026-12-18"));
		assertThat(between("2026-12-18", AppointmentRepeat.NONE, "2026-12-19", "2026-12-31")).isEmpty();
	}

	@Test
	void repeatsEveryWeekFromTheFirstDateOn() {
		assertThat(between("2026-12-04", AppointmentRepeat.WEEKLY, "2026-11-29", "2026-12-31"))
			.isEqualTo(dates("2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"));
		assertThat(between("2026-12-04", AppointmentRepeat.WEEKLY, "2036-12-01", "2036-12-14"))
			.isEqualTo(dates("2036-12-05", "2036-12-12"));
	}

	@Test
	void includesBothEndsOfTheRange() {
		assertThat(between("2026-12-04", AppointmentRepeat.WEEKLY, "2026-12-11", "2026-12-18"))
			.isEqualTo(dates("2026-12-11", "2026-12-18"));
	}

	@Test
	void keepsTheDayOfTheMonthClampedWithoutDrifting() {
		assertThat(between("2026-12-31", AppointmentRepeat.MONTHLY, "2027-01-01", "2027-04-30"))
			.isEqualTo(dates("2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"));
		assertThat(between("2026-12-31", AppointmentRepeat.MONTHLY, "2027-02-28", "2027-02-28")).isEqualTo(dates("2027-02-28"));
	}

	@Test
	void repeatsEveryYearTheTwentyNinthOfFebruaryOnTheTwentyEighthInCommonYears() {
		assertThat(between("2028-02-29", AppointmentRepeat.YEARLY, "2029-01-01", "2032-12-31"))
			.isEqualTo(dates("2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"));
		assertThat(between("2028-02-29", AppointmentRepeat.YEARLY, "2020-01-01", "2028-01-31")).isEmpty();
	}

	@Test
	void tellsWhetherASeriesHappensOnADay() {
		assertThat(Occurrences.occursOn(d("2026-12-04"), AppointmentRepeat.WEEKLY, d("2026-12-11"))).isTrue();
		assertThat(Occurrences.occursOn(d("2026-12-04"), AppointmentRepeat.WEEKLY, d("2026-12-12"))).isFalse();
	}

}
