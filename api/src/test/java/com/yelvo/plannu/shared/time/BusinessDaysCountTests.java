package com.yelvo.plannu.shared.time;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * The business days are counted from a table; the answer must be the one of walking the calendar day by day.
 */
class BusinessDaysCountTests {

	private static int walked(LocalDate from, LocalDate until) {
		int n = 0;
		for (LocalDate day = from; day.isBefore(until); day = day.plusDays(1)) {
			if (BusinessDays.isBusinessDay(day)) {
				n++;
			}
		}
		return n;
	}

	@Test
	void theTableAgreesWithWalkingTheCalendar() {
		Random random = new Random(7);
		LocalDate base = LocalDate.of(1990, 1, 1);
		for (int i = 0; i < 400; i++) {
			LocalDate from = base.plusDays(random.nextInt(40_000));
			LocalDate until = from.plusDays(random.nextInt(4_000));
			assertThat(BusinessDays.count(from, until)).as("%s to %s", from, until).isEqualTo(walked(from, until));
		}
	}

	@Test
	void anEmptyOrBackwardsWindowHasNoDays() {
		LocalDate day = LocalDate.of(2026, 12, 15);
		assertThat(BusinessDays.count(day, day)).isZero();
		assertThat(BusinessDays.count(day, day.minusDays(10))).isZero();
	}

	@Test
	void outsideTheTableItWalksAndStillAgrees() {
		LocalDate from = LocalDate.of(1985, 3, 1);
		LocalDate until = LocalDate.of(1992, 3, 1);
		assertThat(BusinessDays.count(from, until)).isEqualTo(walked(from, until));
		LocalDate late = LocalDate.of(2099, 6, 1);
		LocalDate later = LocalDate.of(2104, 6, 1);
		assertThat(BusinessDays.count(late, later)).isEqualTo(walked(late, later));
	}

	@Test
	void plausibleDatesAreBetween1900And2200() {
		assertThat(PlausibleDates.accepts(LocalDate.of(1900, 1, 1))).isTrue();
		assertThat(PlausibleDates.accepts(LocalDate.of(2200, 12, 31))).isTrue();
		assertThat(PlausibleDates.accepts(LocalDate.of(1899, 12, 31))).isFalse();
		assertThat(PlausibleDates.accepts(LocalDate.of(2201, 1, 1))).isFalse();
		assertThat(PlausibleDates.accepts(LocalDate.MAX)).isFalse();
		assertThat(PlausibleDates.accepts(null)).isFalse();
	}

}
