package com.yelvo.plannu.billing.internal.repositories;

import com.yelvo.plannu.billing.Plan;
import com.yelvo.plannu.billing.SubscriptionStatus;
import com.yelvo.plannu.billing.internal.entities.Subscription;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Plain SQL, like the identity repository: the table is scoped by Row Level Security, so every call must run in a
 * transaction scoped to the workspace of the subscription (the personal one), and the lookup that has no workspace yet
 * is a database function.
 */
@Repository
public class SubscriptionRepository {

	private static final String COLUMNS = "workspace_id, user_id, status, plan, trial_ends_at, current_period_end, asaas_customer_id, asaas_subscription_id";

	private final JdbcClient jdbc;

	SubscriptionRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<Subscription> findByUser(UUID userId) {
		return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE user_id = :user").param("user", userId)
			.query(SubscriptionRepository::map).optional();
	}

	/** Locks the row until the transaction ends, so two webhooks for one account are applied one after the other. */
	public Optional<Subscription> lockByUser(UUID userId) {
		return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE user_id = :user FOR UPDATE").param("user", userId)
			.query(SubscriptionRepository::map).optional();
	}

	public Optional<Subscription> lockByWorkspace(UUID workspaceId) {
		return jdbc.sql("SELECT " + COLUMNS + " FROM subscriptions WHERE workspace_id = :workspace FOR UPDATE")
			.param("workspace", workspaceId).query(SubscriptionRepository::map).optional();
	}

	/**
	 * The workspace an Asaas subscription belongs to or ever belonged to, across workspaces (a database function, see V7),
	 * so a refund of a replaced subscription still finds its account.
	 */
	public Optional<UUID> workspaceOfAsaasSubscription(String asaasSubscriptionId) {
		return jdbc.sql("SELECT billing_workspace_of_asaas_subscription(:id)").param("id", asaasSubscriptionId)
			.query((rs, row) -> rs.getObject(1, UUID.class)).optional().filter(java.util.Objects::nonNull);
	}

	public void save(Subscription s) {
		int changed = jdbc.sql("""
				UPDATE subscriptions SET status = :status, plan = :plan, trial_ends_at = :trial, current_period_end = :period,
					asaas_customer_id = :customer, asaas_subscription_id = :asaas, updated_at = now()
				WHERE user_id = :user
				""")
			.param("status", s.status().name())
			.param("plan", s.plan() == null ? null : s.plan().name())
			.param("trial", s.trialEndsAt() == null ? null : OffsetDateTime.ofInstant(s.trialEndsAt(), ZoneOffset.UTC))
			.param("period", s.currentPeriodEnd())
			.param("customer", s.asaasCustomerId())
			.param("asaas", s.asaasSubscriptionId())
			.param("user", s.userId())
			.update();
		if (changed == 0) {
			throw new IllegalStateException("Subscription not found for the user");
		}
		if (s.asaasSubscriptionId() != null) {
			jdbc.sql("INSERT INTO subscription_asaas_ids (asaas_subscription_id, workspace_id) VALUES (:id, :workspace) ON CONFLICT DO NOTHING")
				.param("id", s.asaasSubscriptionId()).param("workspace", s.workspaceId()).update();
		}
	}

	private static Subscription map(ResultSet rs, int row) throws SQLException {
		String plan = rs.getString("plan");
		OffsetDateTime trial = rs.getObject("trial_ends_at", OffsetDateTime.class);
		Instant trialEndsAt = trial == null ? null : trial.toInstant();
		return new Subscription(rs.getObject("workspace_id", UUID.class), rs.getObject("user_id", UUID.class),
			SubscriptionStatus.valueOf(rs.getString("status")), plan == null ? null : Plan.valueOf(plan), trialEndsAt,
			rs.getObject("current_period_end", LocalDate.class), rs.getString("asaas_customer_id"),
			rs.getString("asaas_subscription_id"));
	}

}
