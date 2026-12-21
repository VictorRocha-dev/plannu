package com.yelvo.plannu.reports.internal.rules;

import com.yelvo.plannu.reports.internal.dto.Granularity;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

/**
 * The rows of a report: port of periodsFor (and the helpers under it) of web/src/domain/reports.ts. The names are
 * written out, not taken from a Locale, so the text does not depend on the JDK's locale data.
 */
public final class ReportPeriods {

	private static final String[] MONTH_NAMES = {"Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
		"Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"};
	private static final String[] MONTH_SHORT = {"Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out",
		"Nov", "Dez"};

	/** {@code start} and {@code end} bound the sums; {@code label} may name days outside them (see weeks). */
	public record Period(String key, String label, String shortLabel, LocalDate start, LocalDate end) {
	}

	private ReportPeriods() {
	}

	public static List<Period> of(Granularity granularity, YearMonth month) {
		return switch (granularity) {
			case WEEKLY -> weeks(month);
			case MONTHLY -> monthsUntil(month);
			case CUMULATIVE -> List.of(wholeMonth(month));
			case DAILY -> days(month);
		};
	}

	/** The months a set of periods spans, from the first one's start to the last one's end. */
	public static YearMonth firstMonth(List<Period> periods) {
		return YearMonth.from(periods.get(0).start());
	}

	public static YearMonth lastMonth(List<Period> periods) {
		return YearMonth.from(periods.get(periods.size() - 1).end());
	}

	private static List<Period> days(YearMonth month) {
		return IntStream.rangeClosed(1, month.lengthOfMonth()).mapToObj(day -> {
			LocalDate date = month.atDay(day);
			String d = pad(date.getDayOfMonth());
			String m = pad(date.getMonthValue());
			return new Period(date.toString(), d + "/" + m + "/" + date.getYear(), d + "/" + m, date, date);
		}).toList();
	}

	/**
	 * Monday to Sunday weeks touching the month. The label names the whole week ("30 Nov à 06 Dez") but only the days
	 * inside the month are summed: the first week of Dec 2026 leaves 30 Nov out.
	 */
	private static List<Period> weeks(YearMonth month) {
		LocalDate first = month.atDay(1);
		LocalDate last = month.atEndOfMonth();
		List<Period> weeks = new ArrayList<>();
		for (LocalDate monday = first.minusDays(first.getDayOfWeek().getValue() - 1); !monday.isAfter(last);
				monday = monday.plusDays(7)) {
			LocalDate sunday = monday.plusDays(6);
			String label = dayMonth(monday) + " à " + dayMonth(sunday);
			weeks.add(new Period(monday.toString(), label, label, monday.isBefore(first) ? first : monday,
				sunday.isAfter(last) ? last : sunday));
		}
		return weeks;
	}

	/** The 12 months ending in {@code month}. */
	private static List<Period> monthsUntil(YearMonth month) {
		return IntStream.range(0, 12).mapToObj(i -> {
			YearMonth m = month.plusMonths(i - 11L);
			return new Period(m.toString(), MONTH_NAMES[m.getMonthValue() - 1] + " " + m.getYear(),
				MONTH_SHORT[m.getMonthValue() - 1] + "/" + pad(m.getYear() % 100), m.atDay(1), m.atEndOfMonth());
		}).toList();
	}

	/** The month as a single row ("Nov de 2026"), for the "acumulado" view. */
	private static Period wholeMonth(YearMonth month) {
		String label = MONTH_SHORT[month.getMonthValue() - 1] + " de " + month.getYear();
		return new Period(month.toString(), label, label, month.atDay(1), month.atEndOfMonth());
	}

	private static String dayMonth(LocalDate date) {
		return pad(date.getDayOfMonth()) + " " + MONTH_SHORT[date.getMonthValue() - 1];
	}

	private static String pad(int n) {
		return n < 10 ? "0" + n : String.valueOf(n);
	}

}
