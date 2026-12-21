package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.dto.ReportKind;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only SQL of the category, tag and series reports. The sums, the grouping and the shares' totals are done by
 * the database; what comes back is one row per group and subcategory, small whatever the number of transactions.
 */
@Repository
public class ReportRepository {

	/** Money of a row as a magnitude of its section: expenses are stored negative. */
	private static final String SIGNED = "CASE WHEN r.type = 'EXPENSE' THEN -r.amount_cents ELSE r.amount_cents END";

	/**
	 * Each row with the main category it counts under: the parent when the category has one, else the category itself;
	 * rows without category fall in "Sem categoria" (grey). The child is the category the row is entered in.
	 */
	private static final String CATEGORIZED = ", categorized AS (SELECT r.id, r.type, r.description, r.amount_cents, "
		+ "r.date, r.report_date, r.paid, r.account_id, r.card_id, r.installment_number, r.installment_total, "
		+ SIGNED + " AS signed_cents, "
		+ "COALESCE(p.id, c.id) AS group_id, COALESCE(p.name, c.name, 'Sem categoria') AS group_name, "
		+ "COALESCE(p.color, c.color, '9ca3af') AS color, COALESCE(p.icon, c.icon) AS icon, "
		+ "c.id AS child_id, COALESCE(c.name, 'Sem categoria') AS child_name "
		+ "FROM report_rows r LEFT JOIN categories c ON c.id = r.category_id "
		+ "LEFT JOIN categories p ON p.id = c.parent_id)";

	private static final String TAGGED = ", tagged AS (SELECT r.id, r.type, r.description, r.amount_cents, r.date, "
		+ "r.report_date, r.paid, r.account_id, r.card_id, r.installment_number, r.installment_total, "
		+ SIGNED + " AS signed_cents, g.id AS tag_id, g.name AS tag_name "
		+ "FROM report_rows r JOIN transaction_tags tt ON tt.transaction_id = r.id JOIN tags g ON g.id = tt.tag_id)";

	/**
	 * A subcategory with its totals (magnitudes): of itself, of its group and of its section.
	 *
	 * @param parent whether it is the group's own items
	 */
	public record ChildTotal(ReportKind kind, String groupKey, String groupName, String color, String icon,
			String childKey, String childName, boolean parent, long totalCents, long groupCents, long kindCents) {
	}

	/** A tag with its total (a magnitude) and the total of its section. */
	public record TagTotal(ReportKind kind, UUID tagId, String name, long totalCents, long kindCents) {
	}

	/** A transaction under a group and subcategory (or tag: both keys are the tag id). */
	public record RowItem(ReportKind kind, String groupKey, String childKey, UUID id, String description,
			LocalDate reportDate, LocalDate date, long amountCents, boolean paid, UUID accountId, UUID cardId,
			Integer installmentNumber, Integer installmentTotal) {
	}

	/** One value of a line: the group's total in a period. */
	public record PeriodTotal(ReportKind kind, String groupKey, int index, long totalCents) {
	}

	private final JdbcClient jdbc;

	ReportRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public List<ChildTotal> categoryTotals(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + CATEGORIZED + """
				, totals AS (
				  SELECT type AS kind, COALESCE(group_id::text, 'none') AS group_key, group_name, color, icon,
				         COALESCE(child_id::text, 'none') AS child_key, child_name,
				         (child_id IS NOT DISTINCT FROM group_id) AS is_parent, sum(signed_cents) AS total_cents
				  FROM categorized
				  GROUP BY type, group_id, group_name, color, icon, child_id, child_name)
				SELECT t.*, sum(total_cents) OVER (PARTITION BY kind, group_key) AS group_cents,
				       sum(total_cents) OVER (PARTITION BY kind) AS kind_cents
				FROM totals t
				""")
			.params(rows.params())
			.query((rs, n) -> new ChildTotal(kind(rs), rs.getString("group_key"), rs.getString("group_name"),
				rs.getString("color"), rs.getString("icon"), rs.getString("child_key"), rs.getString("child_name"),
				rs.getBoolean("is_parent"), rs.getLong("total_cents"), rs.getLong("group_cents"), rs.getLong("kind_cents")))
			.list();
	}

	/** The transactions behind the totals of {@link #categoryTotals}, newest report date first. */
	public List<RowItem> categoryRows(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + CATEGORIZED + """
				SELECT type AS kind, COALESCE(group_id::text, 'none') AS group_key,
				       COALESCE(child_id::text, 'none') AS child_key, id, description, report_date, date, amount_cents,
				       paid, account_id, card_id, installment_number, installment_total
				FROM categorized ORDER BY report_date DESC, id DESC
				""")
			.params(rows.params())
			.query((rs, n) -> row(rs, rs.getString("group_key"), rs.getString("child_key")))
			.list();
	}

	public List<TagTotal> tagTotals(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + TAGGED + """
				, totals AS (
				  SELECT type AS kind, tag_id, tag_name, sum(signed_cents) AS total_cents FROM tagged
				  GROUP BY type, tag_id, tag_name)
				SELECT t.*, sum(total_cents) OVER (PARTITION BY kind) AS kind_cents FROM totals t
				""")
			.params(rows.params())
			.query((rs, n) -> new TagTotal(kind(rs), rs.getObject("tag_id", UUID.class), rs.getString("tag_name"),
				rs.getLong("total_cents"), rs.getLong("kind_cents")))
			.list();
	}

	public List<RowItem> tagRows(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + TAGGED + """
				SELECT type AS kind, tag_id::text AS group_key, id, description, report_date, date, amount_cents, paid,
				       account_id, card_id, installment_number, installment_total
				FROM tagged ORDER BY report_date DESC, id DESC
				""")
			.params(rows.params())
			.query((rs, n) -> row(rs, rs.getString("group_key"), rs.getString("group_key")))
			.list();
	}

	/** Whether some transaction has more than one tag. */
	public boolean hasSharedTags(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + """
				SELECT EXISTS (SELECT 1 FROM report_rows r JOIN transaction_tags tt ON tt.transaction_id = r.id
				               GROUP BY r.id HAVING count(*) > 1)
				""")
			.params(rows.params())
			.query(Boolean.class)
			.single();
	}

	/** The total of each group in each period (only the pairs with rows), summed by the database. */
	public List<PeriodTotal> periodTotals(RowScope scope, List<Period> periods) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		Map<String, Object> params = new HashMap<>(rows.params());
		String values = ReportRowsSql.periodValues(periods, params);
		return jdbc.sql(rows.with() + CATEGORIZED
				+ " SELECT c.type AS kind, COALESCE(c.group_id::text, 'none') AS group_key, periods.idx,"
				+ " sum(c.signed_cents) AS total_cents FROM categorized c JOIN " + values
				+ " ON c.report_date BETWEEN periods.period_start AND periods.period_end"
				+ " GROUP BY c.type, c.group_id, periods.idx")
			.params(params)
			.query((rs, n) -> new PeriodTotal(kind(rs), rs.getString("group_key"), rs.getInt("idx"),
				rs.getLong("total_cents")))
			.list();
	}

	/** The months, among the ones of the scope, that have any expense or income (the history of an average). */
	public Set<YearMonth> monthsWithRows(RowScope scope) {
		ReportRowsSql.Built rows = ReportRowsSql.of(scope);
		return jdbc.sql(rows.with() + " SELECT DISTINCT to_char(report_date, 'YYYY-MM') FROM report_rows")
			.params(rows.params())
			.query(String.class)
			.list().stream().map(YearMonth::parse).collect(Collectors.toSet());
	}

	private static ReportKind kind(ResultSet rs) throws SQLException {
		return ReportKind.valueOf(rs.getString("kind"));
	}

	private static RowItem row(ResultSet rs, String groupKey, String childKey) throws SQLException {
		return new RowItem(kind(rs), groupKey, childKey, rs.getObject("id", UUID.class), rs.getString("description"),
			rs.getObject("report_date", LocalDate.class), rs.getObject("date", LocalDate.class), rs.getLong("amount_cents"),
			rs.getBoolean("paid"), rs.getObject("account_id", UUID.class), rs.getObject("card_id", UUID.class),
			rs.getObject("installment_number", Integer.class), rs.getObject("installment_total", Integer.class));
	}

}
