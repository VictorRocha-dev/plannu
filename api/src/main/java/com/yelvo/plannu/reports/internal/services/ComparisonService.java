package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.reports.internal.dto.ComparisonChildResponse;
import com.yelvo.plannu.reports.internal.dto.ComparisonGroupResponse;
import com.yelvo.plannu.reports.internal.dto.ComparisonReportResponse;
import com.yelvo.plannu.reports.internal.dto.ComparisonSectionResponse;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository.ChildTotal;
import com.yelvo.plannu.reports.internal.repositories.RowScope;
import com.yelvo.plannu.reports.internal.rules.Comparisons;
import com.yelvo.plannu.reports.internal.rules.Comparisons.Compared;
import com.yelvo.plannu.reports.internal.rules.Ordering;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Comparar meses: the categories of a month against another month, or against the mean of the six months before it:
 * port of compareMonths of web/src/domain/report-insights.ts. The database sums by subcategory (both months, both
 * kinds); this merges the two small lists. The mean is rounded per subcategory, so groups and totals add up.
 */
@Service
@Transactional(readOnly = true)
public class ComparisonService {

	/** What {@code first} is when the second month is compared with the mean of the ones before it. */
	public static final String AVERAGE = "average";

	private final ReportRepository reports;
	private final Clock clock;

	ComparisonService(ReportRepository reports, Clock clock) {
		this.reports = reports;
		this.clock = clock;
	}

	public ComparisonReportResponse compare(String first, YearMonth second, ReportBasis basis, boolean wholeMonth) {
		boolean average = AVERAGE.equals(first);
		YearMonth firstMonth = average ? null : parse(first);
		if (second.equals(firstMonth)) {
			throw ProblemException.invalid("first", "Escolha dois meses diferentes.");
		}
		LocalDate today = LocalDate.now(clock);
		Integer day = Comparisons.comparableDay(second, today);
		if (day == null && !average) {
			day = Comparisons.comparableDay(firstMonth, today);
		}
		Integer untilDay = wholeMonth ? null : day;

		YearMonth meanFrom = second.minusMonths(Comparisons.AVERAGE_MONTHS);
		RowScope before = (average ? RowScope.months(meanFrom, second.minusMonths(1), basis)
			: RowScope.months(firstMonth, firstMonth, basis)).withUntilDay(untilDay);
		RowScope now = RowScope.months(second, second, basis).withUntilDay(untilDay);
		// The history is measured before the days are cut.
		int divisor = average ? Comparisons.averageDivisor(
			reports.monthsWithRows(RowScope.months(meanFrom, second.minusMonths(1), basis)), second) : 1;

		List<ChildTotal> nowTotals = reports.categoryTotals(now);
		List<ChildTotal> beforeTotals = reports.categoryTotals(before);
		return new ComparisonReportResponse(average ? AVERAGE : firstMonth.toString(), second.toString(), day,
			section(ReportKind.EXPENSE, nowTotals, beforeTotals, divisor),
			section(ReportKind.INCOME, nowTotals, beforeTotals, divisor));
	}

	private static YearMonth parse(String value) {
		try {
			return YearMonth.parse(value);
		}
		catch (DateTimeException | NullPointerException e) {
			throw ProblemException.invalid("first", "Escolha um mês ou a média dos meses anteriores.");
		}
	}

	private static Map<String, List<ChildTotal>> groups(ReportKind kind, List<ChildTotal> totals) {
		Map<String, List<ChildTotal>> groups = new LinkedHashMap<>();
		for (ChildTotal total : totals) {
			if (total.kind() == kind) {
				groups.computeIfAbsent(total.groupKey(), k -> new ArrayList<>()).add(total);
			}
		}
		return groups;
	}

	private static ComparisonSectionResponse section(ReportKind kind, List<ChildTotal> nowTotals,
			List<ChildTotal> beforeTotals, int divisor) {
		Map<String, List<ChildTotal>> now = groups(kind, nowTotals);
		Map<String, List<ChildTotal>> before = groups(kind, beforeTotals);
		Map<String, ChildTotal> heads = new LinkedHashMap<>();
		before.forEach((key, list) -> heads.put(key, list.get(0)));
		now.forEach((key, list) -> heads.put(key, list.get(0)));

		Comparator<ComparisonGroupResponse> bySize = Comparator
			.comparingLong((ComparisonGroupResponse g) -> Math.abs(g.diffCents())).reversed()
			.thenComparing(ComparisonGroupResponse::name, Ordering.text());
		List<ComparisonGroupResponse> all = heads.entrySet().stream().map(entry -> {
			ChildTotal head = entry.getValue();
			List<ComparisonChildResponse> children = children(now.getOrDefault(entry.getKey(), List.of()),
				before.getOrDefault(entry.getKey(), List.of()), divisor);
			Compared compared = Comparisons.compared(children.stream().mapToLong(ComparisonChildResponse::nowCents).sum(),
				children.stream().mapToLong(ComparisonChildResponse::beforeCents).sum());
			return new ComparisonGroupResponse(head.groupKey(), head.groupName(), head.color(), head.icon(), compared.now(),
				compared.before(), compared.diff(), compared.change(), children);
		}).filter(g -> g.nowCents() != 0 || g.beforeCents() != 0).sorted(bySize).toList();

		Compared total = Comparisons.compared(all.stream().mapToLong(ComparisonGroupResponse::nowCents).sum(),
			all.stream().mapToLong(ComparisonGroupResponse::beforeCents).sum());
		return new ComparisonSectionResponse(kind, total.now(), total.before(), total.diff(), total.change(),
			all.stream().filter(g -> g.diffCents() > 0).toList(), all.stream().filter(g -> g.diffCents() < 0).toList(),
			all.stream().filter(g -> g.diffCents() == 0).toList());
	}

	private static List<ComparisonChildResponse> children(List<ChildTotal> now, List<ChildTotal> before, int divisor) {
		Map<String, ComparisonChildResponse> children = new LinkedHashMap<>();
		for (ChildTotal c : now) {
			children.put(c.childKey(), new ComparisonChildResponse(c.childKey(), c.childName(), c.parent(), c.totalCents(), 0,
				c.totalCents()));
		}
		for (ChildTotal c : before) {
			long current = children.containsKey(c.childKey()) ? children.get(c.childKey()).nowCents() : 0;
			long mean = Comparisons.mean(c.totalCents(), divisor);
			children.put(c.childKey(), new ComparisonChildResponse(c.childKey(), c.childName(), c.parent(), current, mean,
				current - mean));
		}
		return children.values().stream().filter(c -> c.nowCents() != 0 || c.beforeCents() != 0)
			.sorted(Comparator.comparingLong((ComparisonChildResponse c) -> Math.abs(c.diffCents())).reversed()
				.thenComparing(ComparisonChildResponse::name, Ordering.text()))
			.toList();
	}

}
