package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * The common table expression every report starts from: {@code report_rows}, the transactions of a RowScope with the
 * day each one counts on ({@code report_date}). The text is built from fixed pieces; every value is a bind parameter.
 * Row Level Security scopes {@code transactions} and {@code cards} to the workspace of the transaction.
 */
final class ReportRowsSql {

	/** The first day of the invoice month, as a date. */
	private static final String INVOICE_FIRST = "to_date(t.invoice_month || '-01', 'YYYY-MM-DD')";

	/**
	 * Card items follow the basis; account items always count on their own date, even as installments. For the invoice
	 * basis a card item counts on the due day of its invoice, clamped to the month's last day (31 in February).
	 */
	private static final String INVOICE_DATE = "CASE WHEN t.card_id IS NULL OR t.invoice_month IS NULL THEN t.date ELSE ("
		+ INVOICE_FIRST + " + (LEAST(c.due_day, EXTRACT(DAY FROM " + INVOICE_FIRST
		+ " + INTERVAL '1 month' - INTERVAL '1 day')::int) - 1))::date END";

	record Built(String with, Map<String, Object> params) {
	}

	private ReportRowsSql() {
	}

	static String reportDate(ReportBasis basis) {
		return switch (basis) {
			case INSTALLMENT -> "t.date";
			case PURCHASE -> "CASE WHEN t.card_id IS NULL THEN t.date ELSE t.purchase_date END";
			case INVOICE -> INVOICE_DATE;
		};
	}

	/** {@code WITH report_rows AS (...)}; continue it with {@code , other AS (...)} or a SELECT. */
	static Built of(RowScope scope) {
		Map<String, Object> params = new HashMap<>();
		StringBuilder where = new StringBuilder(scope.kind() == null ? "t.type IN ('EXPENSE', 'INCOME')" : "t.type = :kind");
		if (scope.kind() != null) {
			params.put("kind", scope.kind().name());
		}
		category(scope, where, params);
		origins(scope, where, params);
		if (!scope.tags().isEmpty()) {
			where.append(" AND EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id AND tt.tag_id IN (:tags))");
			params.put("tags", scope.tags());
		}
		if (scope.paid() != null) {
			where.append(" AND t.paid = :paid");
			params.put("paid", scope.paid());
		}
		StringBuilder outer = new StringBuilder("x.report_date BETWEEN :first AND :last");
		params.put("first", scope.from());
		params.put("last", scope.to());
		if (scope.untilDay() != null) {
			outer.append(" AND EXTRACT(DAY FROM x.report_date) <= :untilDay");
			params.put("untilDay", scope.untilDay());
		}
		String with = "WITH report_rows AS (SELECT * FROM (SELECT t.id, t.type, t.description, t.amount_cents, t.date, t.paid, "
			+ "t.account_id, t.card_id, t.category_id, t.installment_number, t.installment_total, t.series_id, "
			+ "t.series_kind, t.invoice_month, " + reportDate(scope.basis()) + " AS report_date "
			+ "FROM transactions t LEFT JOIN cards c ON c.id = t.card_id WHERE " + where + ") x WHERE " + outer + ")";
		return new Built(with, params);
	}

	private static void category(RowScope scope, StringBuilder where, Map<String, Object> params) {
		boolean listed = !scope.categories().isEmpty();
		if (listed && scope.uncategorized()) {
			where.append(" AND (t.category_id IN (:categories) OR t.category_id IS NULL)");
		}
		else if (listed) {
			where.append(" AND t.category_id IN (:categories)");
		}
		else if (scope.uncategorized()) {
			where.append(" AND t.category_id IS NULL");
		}
		if (listed) {
			params.put("categories", scope.categories());
		}
	}

	private static void origins(RowScope scope, StringBuilder where, Map<String, Object> params) {
		List<String> origins = new ArrayList<>();
		if (!scope.accounts().isEmpty()) {
			origins.add("t.account_id IN (:accounts)");
			params.put("accounts", scope.accounts());
		}
		if (!scope.cards().isEmpty()) {
			origins.add("t.card_id IN (:cards)");
			params.put("cards", scope.cards());
		}
		if (!origins.isEmpty()) {
			where.append(" AND (").append(String.join(" OR ", origins)).append(")");
		}
	}

	/**
	 * {@code (VALUES (idx, start, end), ...)} of the periods of a report, to join the rows to their period in the
	 * database. The dates and indexes are bind parameters (p0i, p0s, p0e, ...).
	 */
	static String periodValues(List<ReportPeriods.Period> periods, Map<String, Object> params) {
		StringBuilder values = new StringBuilder("(VALUES ");
		for (int i = 0; i < periods.size(); i++) {
			values.append(i == 0 ? "" : ", ").append(i == 0
				? "(CAST(:p0i AS integer), CAST(:p0s AS date), CAST(:p0e AS date))"
				: "(:p" + i + "i, :p" + i + "s, :p" + i + "e)");
			params.put("p" + i + "i", i);
			params.put("p" + i + "s", periods.get(i).start());
			params.put("p" + i + "e", periods.get(i).end());
		}
		return values.append(") AS periods(idx, period_start, period_end)").toString();
	}

}
