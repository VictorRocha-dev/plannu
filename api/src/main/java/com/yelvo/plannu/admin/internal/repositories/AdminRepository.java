package com.yelvo.plannu.admin.internal.repositories;

import com.yelvo.plannu.admin.internal.dto.CancellationFeedbackResponse;
import com.yelvo.plannu.billing.CancelReason;
import com.yelvo.plannu.billing.Plan;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The only door across workspaces: each call is a SECURITY DEFINER function of V7__billing_and_admin.sql that returns counts,
 * bytes and dates, never an amount, a balance, a description, a file name or a CPF. No transaction is opened, so no workspace
 * is bound: Row Level Security would hide every row from a plain query, which is the point.
 */
@Repository
public class AdminRepository {

	public record StatusPlanCount(String status, String plan, long accounts) {
	}

	public record DailyCount(LocalDate day, long accounts) {
	}

	public record UserRow(UUID id, String name, String email, Instant createdAt, Instant lastSeenAt, String plan, String status,
			Instant endsAt, long transactions, long attachmentBytes, boolean ownerSeen, boolean granted, long total) {
	}

	public record TableBytes(String name, long bytes) {
	}

	private final JdbcClient jdbc;

	AdminRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public List<StatusPlanCount> subscriptionCounts() {
		return jdbc.sql("SELECT status, plan, accounts FROM admin_subscription_counts()")
			.query((rs, row) -> new StatusPlanCount(rs.getString("status"), rs.getString("plan"), rs.getLong("accounts"))).list();
	}

	public long periodsEnding(int days) {
		return jdbc.sql("SELECT admin_periods_ending(:days)").param("days", days).query(Long.class).single();
	}

	public List<DailyCount> signupsPerDay(int days) {
		return jdbc.sql("SELECT day, accounts FROM admin_signups_per_day(:days)").param("days", days)
			.query((rs, row) -> new DailyCount(rs.getObject("day", LocalDate.class), rs.getLong("accounts"))).list();
	}

	/** The newest answers of people who canceled, without who they are (V15). */
	public List<CancellationFeedbackResponse> cancellationFeedback(int limit) {
		return jdbc.sql("SELECT day, plan, reason, comment FROM admin_cancellation_feedback(:limit)").param("limit", limit).query((rs, row) -> {
			String plan = rs.getString("plan");
			String reason = rs.getString("reason");
			return new CancellationFeedbackResponse(rs.getObject("day", LocalDate.class), plan == null ? null : Plan.valueOf(plan),
				reason == null ? null : CancelReason.valueOf(reason), rs.getString("comment"));
		}).list();
	}

	public List<UserRow> users(String search, String sort, boolean descending, int limit, int offset) {
		return jdbc.sql("SELECT * FROM admin_list_users(:search, :sort, :desc, :limit, :offset)")
			.param("search", search).param("sort", sort).param("desc", descending).param("limit", limit).param("offset", offset)
			.query((rs, row) -> new UserRow(rs.getObject("user_id", UUID.class), rs.getString("name"), rs.getString("email"),
				instant(rs.getObject("created_at", OffsetDateTime.class)), instant(rs.getObject("last_seen_at", OffsetDateTime.class)),
				rs.getString("plan"), rs.getString("status"), instant(rs.getObject("ends_at", OffsetDateTime.class)),
				rs.getLong("transactions"), rs.getLong("attachment_bytes"), rs.getBoolean("owner_seen"), rs.getBoolean("granted"), rs.getLong("total")))
			.list();
	}

	/** Size of the whole database, from the catalog (not workspace data). */
	public long databaseBytes() {
		return jdbc.sql("SELECT pg_database_size(current_database())").query(Long.class).single();
	}

	/** The biggest tables of the schema with their total size (table, indexes and TOAST). */
	public List<TableBytes> biggestTables(int limit) {
		return jdbc.sql("""
				SELECT c.relname AS name, pg_total_relation_size(c.oid) AS bytes
				FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
				ORDER BY bytes DESC, name LIMIT :limit
				""").param("limit", limit)
			.query((rs, row) -> new TableBytes(rs.getString("name"), rs.getLong("bytes"))).list();
	}

	private static Instant instant(OffsetDateTime value) {
		return value == null ? null : value.toInstant();
	}

}
