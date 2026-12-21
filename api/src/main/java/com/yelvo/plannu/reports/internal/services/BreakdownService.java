package com.yelvo.plannu.reports.internal.services;

import com.yelvo.plannu.reports.internal.dto.CategoryReportResponse;
import com.yelvo.plannu.reports.internal.dto.CategorySeriesResponse;
import com.yelvo.plannu.reports.internal.dto.Granularity;
import com.yelvo.plannu.reports.internal.dto.PeriodResponse;
import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportChildResponse;
import com.yelvo.plannu.reports.internal.dto.ReportGroupResponse;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.dto.ReportRowResponse;
import com.yelvo.plannu.reports.internal.dto.ReportSectionResponse;
import com.yelvo.plannu.reports.internal.dto.SeriesLineResponse;
import com.yelvo.plannu.reports.internal.dto.SeriesSectionResponse;
import com.yelvo.plannu.reports.internal.dto.TagReportResponse;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository.ChildTotal;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository.PeriodTotal;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository.RowItem;
import com.yelvo.plannu.reports.internal.repositories.ReportRepository.TagTotal;
import com.yelvo.plannu.reports.internal.repositories.RowScope;
import com.yelvo.plannu.reports.internal.rules.Ordering;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Clock;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The category, tag and by-period reports of Relatórios: port of categorySection, tagSection and sectionSeries of
 * web/src/domain/reports.ts. The database sums and groups; this only orders (biggest first, ties by name) and shapes.
 */
@Service
@Transactional(readOnly = true)
public class BreakdownService {

	/** Tags have no color of their own: each keeps one from this set. */
	private static final String[] TAG_COLORS = {"3b82f6", "f97316", "0f766e", "a855f7", "eab308", "ec4899", "10b981",
		"6366f1", "ef4444", "06b6d4"};

	private record RowKey(ReportKind kind, String groupKey, String childKey) {
	}

	private final ReportRepository reports;
	private final Clock clock;

	BreakdownService(ReportRepository reports, Clock clock) {
		this.reports = reports;
		this.clock = clock;
	}

	public CategoryReportResponse categories(YearMonth month, ReportBasis basis, List<UUID> categories,
			List<UUID> accounts, List<UUID> cards, Boolean paid) {
		YearMonth m = month(month);
		RowScope scope = RowScope.months(m, m, basis).withFilters(categories, accounts, cards, paid);
		List<ChildTotal> totals = reports.categoryTotals(scope);
		Map<RowKey, List<ReportRowResponse>> rows = rowsByKey(reports.categoryRows(scope));
		return new CategoryReportResponse(section(ReportKind.EXPENSE, totals, rows), section(ReportKind.INCOME, totals, rows));
	}

	public CategorySeriesResponse series(YearMonth month, Granularity granularity, ReportBasis basis,
			List<UUID> categories, List<UUID> accounts, List<UUID> cards, Boolean paid) {
		if (granularity == Granularity.CUMULATIVE) {
			throw ProblemException.invalid("period", "Escolha diário, semanal ou mensal.");
		}
		List<Period> periods = ReportPeriods.of(granularity, month(month));
		RowScope scope = RowScope.months(ReportPeriods.firstMonth(periods), ReportPeriods.lastMonth(periods), basis)
			.withFilters(categories, accounts, cards, paid);
		List<ChildTotal> totals = reports.categoryTotals(scope);
		Map<RowKey, long[]> values = new LinkedHashMap<>();
		for (PeriodTotal total : reports.periodTotals(scope, periods)) {
			values.computeIfAbsent(new RowKey(total.kind(), total.groupKey(), null), k -> new long[periods.size()])[total.index()] = total.totalCents();
		}
		return new CategorySeriesResponse(
			periods.stream().map(p -> new PeriodResponse(p.key(), p.label(), p.shortLabel(), p.start(), p.end())).toList(),
			lines(ReportKind.EXPENSE, totals, values, periods.size()), lines(ReportKind.INCOME, totals, values, periods.size()));
	}

	public TagReportResponse tags(YearMonth month, ReportBasis basis) {
		YearMonth m = month(month);
		RowScope scope = RowScope.months(m, m, basis);
		List<TagTotal> totals = reports.tagTotals(scope);
		Map<RowKey, List<ReportRowResponse>> rows = rowsByKey(reports.tagRows(scope));
		return new TagReportResponse(tagSection(ReportKind.EXPENSE, totals, rows), tagSection(ReportKind.INCOME, totals, rows),
			reports.hasSharedTags(scope));
	}

	private YearMonth month(YearMonth month) {
		return month != null ? month : YearMonth.now(clock);
	}

	private static Map<RowKey, List<ReportRowResponse>> rowsByKey(List<RowItem> items) {
		Map<RowKey, List<ReportRowResponse>> rows = new LinkedHashMap<>();
		for (RowItem item : items) {
			rows.computeIfAbsent(new RowKey(item.kind(), item.groupKey(), item.childKey()), k -> new ArrayList<>())
				.add(new ReportRowResponse(item.id(), item.description(), item.reportDate(), item.date(), item.amountCents(),
					item.paid(), item.accountId(), item.cardId(), item.installmentNumber(), item.installmentTotal()));
		}
		return rows;
	}

	/** Groups by total, biggest first; inside, the subcategories by total with the group's own items last. */
	private static ReportSectionResponse section(ReportKind kind, List<ChildTotal> totals,
			Map<RowKey, List<ReportRowResponse>> rows) {
		Map<String, List<ChildTotal>> byGroup = new LinkedHashMap<>();
		long sectionTotal = 0;
		for (ChildTotal total : totals) {
			if (total.kind() == kind) {
				byGroup.computeIfAbsent(total.groupKey(), k -> new ArrayList<>()).add(total);
				sectionTotal = total.kindCents();
			}
		}
		long all = sectionTotal;
		Comparator<ChildTotal> children = Comparator.comparing(ChildTotal::parent)
			.thenComparing(Ordering.byTotal(ChildTotal::totalCents, ChildTotal::childName));
		List<ReportGroupResponse> groups = byGroup.values().stream().map(list -> {
			ChildTotal first = list.get(0);
			List<ReportChildResponse> kids = list.stream().sorted(children).map(c -> new ReportChildResponse(c.childKey(),
				c.childName(), c.parent(), c.totalCents(),
				rows.getOrDefault(new RowKey(kind, c.groupKey(), c.childKey()), List.of()))).toList();
			return new ReportGroupResponse(first.groupKey(), first.groupName(), first.color(), first.icon(), first.groupCents(),
				share(first.groupCents(), all), kids);
		}).sorted(Ordering.byTotal(ReportGroupResponse::totalCents, ReportGroupResponse::name)).toList();
		return new ReportSectionResponse(kind, all, groups);
	}

	private static ReportSectionResponse tagSection(ReportKind kind, List<TagTotal> totals,
			Map<RowKey, List<ReportRowResponse>> rows) {
		long all = totals.stream().filter(t -> t.kind() == kind).mapToLong(TagTotal::kindCents).findFirst().orElse(0);
		List<ReportGroupResponse> groups = totals.stream().filter(t -> t.kind() == kind).map(t -> {
			String key = t.tagId().toString();
			return new ReportGroupResponse(key, t.name(), TAG_COLORS[Math.floorMod(t.tagId().hashCode(), TAG_COLORS.length)],
				null, t.totalCents(), share(t.totalCents(), all), List.of(new ReportChildResponse(key, t.name(), true,
					t.totalCents(), rows.getOrDefault(new RowKey(kind, key, key), List.of()))));
		}).sorted(Ordering.byTotal(ReportGroupResponse::totalCents, ReportGroupResponse::name)).toList();
		return new ReportSectionResponse(kind, all, groups);
	}

	private static double share(long total, long section) {
		return section != 0 ? (double) total / section : 0;
	}

	/** One line per group, in the order of the section, with the group's total in each period. */
	private static SeriesSectionResponse lines(ReportKind kind, List<ChildTotal> totals, Map<RowKey, long[]> values,
			int periods) {
		Map<String, ChildTotal> groups = new LinkedHashMap<>();
		totals.stream().filter(t -> t.kind() == kind).forEach(t -> groups.putIfAbsent(t.groupKey(), t));
		List<SeriesLineResponse> lines = groups.values().stream()
			.sorted(Ordering.byTotal(ChildTotal::groupCents, ChildTotal::groupName))
			.map(g -> new SeriesLineResponse(g.groupKey(), g.groupName(), g.color(), g.icon(), boxed(
				values.getOrDefault(new RowKey(kind, g.groupKey(), null), new long[periods]))))
			.toList();
		return new SeriesSectionResponse(kind, lines);
	}

	private static List<Long> boxed(long[] values) {
		List<Long> list = new ArrayList<>(values.length);
		for (long value : values) {
			list.add(value);
		}
		return list;
	}

}
