package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.dto.ReportBasis;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * What is already entered from a month on (installments and fixed expenses), on the invoice basis: card items count in
 * the month their invoice is due, account items on their own date.
 */
@Repository
public class CommitmentRepository {

	/** An open invoice: where a card item counts as not paid yet. */
	public record BillKey(UUID cardId, String month) {
	}

	/** The sums of a month. Installments and fixed are magnitudes. */
	public record MonthSums(YearMonth month, long installments, long fixed, long income) {
	}

	/** The next occurrence of a series, with what is left of it. */
	public record Next(String key, String description, UUID categoryId, UUID accountId, UUID cardId, long amountCents,
			Integer number, Integer total, LocalDate date, long left, long owedCents, LocalDate lastDate) {
	}

	private final JdbcClient jdbc;

	CommitmentRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Sums of the months from {@code from} to {@code last}; every row counts, settled or not. */
	public List<MonthSums> months(YearMonth from, YearMonth last) {
		ReportRowsSql.Built rows = ReportRowsSql.of(RowScope.months(from, last, ReportBasis.INVOICE));
		return jdbc.sql(rows.with() + """
				SELECT to_char(report_date, 'YYYY-MM') AS month,
				       COALESCE(sum(-amount_cents) FILTER (WHERE type = 'EXPENSE' AND series_kind = 'INSTALLMENT'), 0) AS installments,
				       COALESCE(sum(-amount_cents) FILTER (WHERE type = 'EXPENSE' AND series_kind = 'FIXED'), 0) AS fixed,
				       COALESCE(sum(amount_cents) FILTER (WHERE type = 'INCOME'), 0) AS income
				FROM report_rows GROUP BY 1
				""")
			.params(rows.params())
			.query((rs, n) -> new MonthSums(YearMonth.parse(rs.getString("month")), rs.getLong("installments"),
				rs.getLong("fixed"), rs.getLong("income")))
			.list();
	}

	/**
	 * The next occurrence of each series of expenses of the kind that is not settled, from {@code from} on, with how
	 * many remain and what they add up to. A row with no series is a series of its own. Settled: an account item that
	 * is paid, or a card item whose invoice is not among the open ones.
	 */
	public List<Next> next(YearMonth from, String seriesKind, List<BillKey> open) {
		ReportRowsSql.Built rows = ReportRowsSql.of(RowScope.months(from, YearMonth.of(9999, 12), ReportBasis.INVOICE));
		Map<String, Object> params = new HashMap<>(rows.params());
		params.put("seriesKind", seriesKind);
		StringBuilder settled = new StringBuilder("CASE WHEN r.card_id IS NULL THEN r.paid ELSE ");
		if (open.isEmpty()) {
			settled.append("true");
		}
		else {
			settled.append("NOT COALESCE((r.card_id, r.invoice_month) IN (");
			for (int i = 0; i < open.size(); i++) {
				settled.append(i == 0 ? "" : ", ").append("(:c").append(i).append(", :m").append(i).append(")");
				params.put("c" + i, open.get(i).cardId());
				params.put("m" + i, open.get(i).month());
			}
			settled.append("), false)");
		}
		settled.append(" END");
		return jdbc.sql(rows.with() + ", keyed AS (SELECT r.*, COALESCE(r.series_id::text, 'row:' || r.id::text) AS series_key "
				+ "FROM report_rows r WHERE r.type = 'EXPENSE' AND r.series_kind = :seriesKind AND NOT (" + settled + ")), "
				+ """
				ranked AS (
				  SELECT k.*, row_number() OVER (PARTITION BY series_key ORDER BY report_date, COALESCE(installment_number, 0), id) AS rn,
				         count(*) OVER (PARTITION BY series_key) AS left_count,
				         sum(-amount_cents) OVER (PARTITION BY series_key) AS owed,
				         max(report_date) OVER (PARTITION BY series_key) AS last_date
				  FROM keyed k)
				SELECT series_key, description, category_id, account_id, card_id, amount_cents, installment_number,
				       installment_total, report_date, left_count, owed, last_date
				FROM ranked WHERE rn = 1
				""")
			.params(params)
			.query((rs, n) -> new Next(rs.getString("series_key"), rs.getString("description"),
				rs.getObject("category_id", UUID.class), rs.getObject("account_id", UUID.class),
				rs.getObject("card_id", UUID.class), rs.getLong("amount_cents"),
				rs.getObject("installment_number", Integer.class), rs.getObject("installment_total", Integer.class),
				rs.getObject("report_date", LocalDate.class), rs.getLong("left_count"), rs.getLong("owed"),
				rs.getObject("last_date", LocalDate.class)))
			.list();
	}

}
