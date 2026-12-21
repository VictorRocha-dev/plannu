package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.dto.ReportKind;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only SQL behind the widgets of the home: month totals, "Maiores gastos" and the unpaid items.
 */
@Repository
public class OverviewRepository {

	public record MonthTotals(long income, long expense) {
	}

	public record CategoryTotal(UUID categoryId, long totalCents, long count) {
	}

	public record Pending(UUID id, String description, LocalDate date, long amountCents, UUID categoryId) {
	}

	/** A transaction of the drill-down of a category (same shape as a report row). */
	public record Item(UUID id, String description, LocalDate reportDate, LocalDate date, long amountCents, boolean paid,
			UUID accountId, UUID cardId, Integer installmentNumber, Integer installmentTotal) {
	}

	private final JdbcClient jdbc;

	OverviewRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/**
	 * Cash basis: incomes and expenses on accounts (card items out), minus each card invoice due in the month: what was
	 * paid on it, or the open total while unpaid. Transfers and adjustments are left out.
	 */
	public MonthTotals monthTotals(YearMonth month) {
		return jdbc.sql("""
				SELECT COALESCE(sum(amount_cents) FILTER (WHERE type = 'INCOME'), 0) AS income,
				       COALESCE(sum(amount_cents) FILTER (WHERE type = 'EXPENSE'), 0) - (
				         SELECT COALESCE(sum(CASE WHEN paid > 0 THEN paid ELSE GREATEST(0, -total) END), 0)
				         FROM (SELECT COALESCE(sum(amount_cents) FILTER (WHERE type <> 'INVOICE_PAYMENT'), 0) AS total,
				                      COALESCE(-sum(amount_cents) FILTER (WHERE type = 'INVOICE_PAYMENT'), 0) AS paid
				               FROM transactions WHERE card_id IS NOT NULL AND invoice_month = :month
				               GROUP BY card_id) bills) AS expense
				FROM transactions WHERE account_id IS NOT NULL AND card_id IS NULL AND date BETWEEN :start AND :end
				""")
			.param("month", month.toString())
			.param("start", month.atDay(1))
			.param("end", month.atEndOfMonth())
			.query((rs, n) -> new MonthTotals(rs.getLong("income"), rs.getLong("expense")))
			.single();
	}

	/** Totals by category of one kind, in the order of the sum (the biggest expense first). */
	public List<CategoryTotal> categoryTotals(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + " SELECT category_id, sum(amount_cents) AS total_cents, count(*) AS n FROM report_rows "
				+ "GROUP BY category_id ORDER BY total_cents, category_id")
			.params(rows.params())
			.query((rs, i) -> new CategoryTotal(rs.getObject("category_id", UUID.class), rs.getLong("total_cents"),
				rs.getLong("n")))
			.list();
	}

	/** The transactions of the scope, newest date first. */
	public List<Item> items(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + " SELECT id, description, report_date, date, amount_cents, paid, account_id, card_id, "
				+ "installment_number, installment_total FROM report_rows ORDER BY date DESC, id DESC")
			.params(rows.params())
			.query((rs, n) -> new Item(rs.getObject("id", UUID.class), rs.getString("description"),
				rs.getObject("report_date", LocalDate.class), rs.getObject("date", LocalDate.class),
				rs.getLong("amount_cents"), rs.getBoolean("paid"), rs.getObject("account_id", UUID.class),
				rs.getObject("card_id", UUID.class), rs.getObject("installment_number", Integer.class),
				rs.getObject("installment_total", Integer.class)))
			.list();
	}

	/** Unpaid account items of the kind due up to {@code until} (overdue ones included), oldest first. */
	public List<Pending> pending(ReportKind kind, LocalDate until) {
		return jdbc.sql("""
				SELECT id, description, date, amount_cents, category_id FROM transactions
				WHERE NOT paid AND card_id IS NULL AND type = :kind AND date <= :until ORDER BY date, id
				""")
			.param("kind", kind.name())
			.param("until", until)
			.query((rs, n) -> new Pending(rs.getObject("id", UUID.class), rs.getString("description"),
				rs.getObject("date", LocalDate.class), rs.getLong("amount_cents"), rs.getObject("category_id", UUID.class)))
			.list();
	}

}
