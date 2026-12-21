package com.yelvo.plannu.reports.internal.repositories;

import com.yelvo.plannu.reports.internal.rules.FlowRows.Sums;
import com.yelvo.plannu.reports.internal.rules.ReportPeriods.Period;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Cash movements of the accounts, summed by the database. Over all accounts, transfers cancel out and are left out;
 * for one account they are money in or out. Card purchases are not here: only the payment of their invoice moves money.
 */
@Repository
public class CashFlowRepository {

	private static final String ALL_ACCOUNTS = "t.account_id IS NOT NULL AND t.type <> 'TRANSFER'";
	private static final String ONE_ACCOUNT = "(t.account_id = :account OR t.to_account_id = :account)";

	private final JdbcClient jdbc;

	CashFlowRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** What moved before the first day: the balance the first period starts from. */
	public long opening(UUID account, boolean includeUnpaid, LocalDate start, LocalDate end) {
		Map<String, Object> params = params(account, start, end);
		return jdbc.sql(movements(account, includeUnpaid) + " SELECT COALESCE(sum(cents), 0) FROM moves WHERE date < :start")
			.params(params)
			.query(Long.class)
			.single();
	}

	/** Entradas, Saídas and adjustments of each period; the periods with no movement are absent. */
	public Map<Integer, Sums> sums(UUID account, boolean includeUnpaid, LocalDate start, LocalDate end,
			List<Period> periods) {
		Map<String, Object> params = params(account, start, end);
		String values = ReportRowsSql.periodValues(periods, params);
		Map<Integer, Sums> sums = new HashMap<>();
		jdbc.sql(movements(account, includeUnpaid) + """
				SELECT periods.idx,
				       COALESCE(sum(cents) FILTER (WHERE NOT adjustment AND cents > 0), 0) AS income,
				       COALESCE(sum(cents) FILTER (WHERE NOT adjustment AND cents <= 0), 0) AS expense,
				       COALESCE(sum(cents) FILTER (WHERE adjustment), 0) AS adjustment
				FROM moves JOIN\s""" + values + " ON moves.date BETWEEN periods.period_start AND periods.period_end"
				+ " WHERE moves.date >= :start GROUP BY periods.idx")
			.params(params)
			.query((rs, n) -> {
				sums.put(rs.getInt("idx"), new Sums(rs.getLong("income"), rs.getLong("expense"), rs.getLong("adjustment")));
				return null;
			}).list();
		return sums;
	}

	/** The cards (archived or not) whose invoices are paid from the account. */
	public Set<UUID> cardsPaidFrom(UUID account) {
		return Set.copyOf(jdbc.sql("SELECT id FROM cards WHERE payment_account_id = :account")
			.param("account", account)
			.query(UUID.class)
			.list());
	}

	private static Map<String, Object> params(UUID account, LocalDate start, LocalDate end) {
		Map<String, Object> params = new HashMap<>();
		params.put("start", start);
		params.put("end", end);
		if (account != null) {
			params.put("account", account);
		}
		return params;
	}

	/**
	 * The signed movements up to the last day, as a CTE: {@code moves(date, cents, adjustment)}. Unpaid items count only
	 * when asked. For one account a transfer leaves it (negative) or enters it (positive).
	 */
	private static String movements(UUID account, boolean includeUnpaid) {
		String paid = includeUnpaid ? "" : " AND t.paid";
		if (account == null) {
			return "WITH moves AS (SELECT t.date, t.amount_cents AS cents, (t.type = 'ADJUSTMENT') AS adjustment "
				+ "FROM transactions t WHERE " + ALL_ACCOUNTS + " AND t.date <= :end" + paid + ") ";
		}
		return "WITH moves AS (SELECT t.date, CASE WHEN t.type = 'TRANSFER' AND t.account_id = :account "
			+ "THEN -t.amount_cents ELSE t.amount_cents END AS cents, (t.type = 'ADJUSTMENT') AS adjustment "
			+ "FROM transactions t WHERE " + ONE_ACCOUNT + " AND t.date <= :end" + paid + ") ";
	}

}
