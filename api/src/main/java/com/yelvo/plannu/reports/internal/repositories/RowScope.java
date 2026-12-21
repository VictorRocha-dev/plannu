package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.dto.ReportKind;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

/**
 * Which transactions a report reads: expenses and incomes (or one of them) whose report date falls in a range, narrowed
 * by exact categories (a parent id stands for its own items only), origins (an account OR a card), tags and status.
 *
 * @param kind null for both
 * @param uncategorized also (or only, with no categories) the ones without category
 * @param paid null for both
 * @param untilDay only report dates on this day of the month or before it
 */
public record RowScope(LocalDate from, LocalDate to, ReportBasis basis, ReportKind kind, List<UUID> categories,
		boolean uncategorized, List<UUID> accounts, List<UUID> cards, List<UUID> tags, Boolean paid, Integer untilDay) {

	/** Every expense and income of the months, with no filter. */
	public static RowScope months(YearMonth from, YearMonth to, ReportBasis basis) {
		return new RowScope(from.atDay(1), to.atEndOfMonth(), basis, null, List.of(), false, List.of(), List.of(),
			List.of(), null, null);
	}

	public RowScope withFilters(List<UUID> categories, List<UUID> accounts, List<UUID> cards, Boolean paid) {
		return new RowScope(from, to, basis, kind, categories, uncategorized, accounts, cards, tags, paid, untilDay);
	}

	public RowScope withUntilDay(Integer untilDay) {
		return new RowScope(from, to, basis, kind, categories, uncategorized, accounts, cards, tags, paid, untilDay);
	}

	public RowScope withKind(ReportKind kind) {
		return new RowScope(from, to, basis, kind, categories, uncategorized, accounts, cards, tags, paid, untilDay);
	}

	/** Also (or, with no categories, only) the transactions without category. */
	public RowScope withUncategorized(boolean uncategorized) {
		return new RowScope(from, to, basis, kind, categories, uncategorized, accounts, cards, tags, paid, untilDay);
	}

}
