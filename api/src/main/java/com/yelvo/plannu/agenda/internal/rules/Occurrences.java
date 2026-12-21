package com.yelvo.plannu.agenda.internal.rules;

import com.yelvo.plannu.agenda.internal.dto.AppointmentRepeat;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * The dates of an appointment: one row per series, occurrences computed when read. Port of occurrencesBetween of the
 * old appointments.ts.
 */
public final class Occurrences {

	private Occurrences() {
	}

	/** Dates of an appointment between {@code from} and {@code to} (both included). Monthly and yearly keep the day, clamped to the month. */
	public static List<LocalDate> between(LocalDate date, AppointmentRepeat repeat, LocalDate from, LocalDate to) {
		if (repeat == AppointmentRepeat.NONE) {
			return !date.isBefore(from) && !date.isAfter(to) ? List.of(date) : List.of();
		}
		List<LocalDate> out = new ArrayList<>();
		for (long i = firstIndex(date, repeat, from);; i++) {
			LocalDate occurrence = occurrence(date, repeat, i);
			if (occurrence.isAfter(to)) {
				return out;
			}
			if (!occurrence.isBefore(from)) {
				out.add(occurrence);
			}
		}
	}

	public static boolean occursOn(LocalDate date, AppointmentRepeat repeat, LocalDate day) {
		return !between(date, repeat, day, day).isEmpty();
	}

	/** Date of occurrence {@code index} (0 = the first); months are counted from the first date, so the day does not drift. */
	private static LocalDate occurrence(LocalDate start, AppointmentRepeat repeat, long index) {
		return switch (repeat) {
			case WEEKLY -> start.plusDays(7 * index);
			case MONTHLY -> start.plusMonths(index);
			case YEARLY -> start.plusMonths(12 * index);
			case NONE -> start;
		};
	}

	/** An index at or just before the first occurrence on or after {@code from}, so old series do not loop from their start. */
	private static long firstIndex(LocalDate date, AppointmentRepeat repeat, LocalDate from) {
		if (!from.isAfter(date)) {
			return 0;
		}
		if (repeat == AppointmentRepeat.WEEKLY) {
			return ChronoUnit.DAYS.between(date, from) / 7;
		}
		long months = ChronoUnit.MONTHS.between(YearMonth.from(date), YearMonth.from(from));
		return months / (repeat == AppointmentRepeat.YEARLY ? 12 : 1);
	}

}
