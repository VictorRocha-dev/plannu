package com.yelvo.plannu.billing.internal.repositories;

import java.time.LocalDate;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * What stays of an account's charges when the account is deleted (billing_retained_records, see V11) and the removal of the rest.
 * The app role can add a record but never read it back, so nothing here selects from it. Runs in a transaction scoped to the
 * workspace of the subscription.
 */
@Repository
public class RetainedBillingRepository {

	private final JdbcClient jdbc;

	RetainedBillingRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/**
	 * Keeps one record per Asaas subscription the workspace ever had (the customer, the plan, the amount, the last status and the
	 * paid period), then deletes the subscription and its history. Does nothing when there is nothing left, so it can run twice.
	 */
	public void retainAndDelete(UUID workspaceId, LocalDate retainUntil) {
		jdbc.sql("""
				INSERT INTO billing_retained_records (asaas_subscription_id, asaas_customer_id, plan, charge_cents, last_status, period_end, retain_until)
				SELECT i.asaas_subscription_id, s.asaas_customer_id, s.plan, s.charge_cents, s.status, s.current_period_end, :until
				FROM subscription_asaas_ids i LEFT JOIN subscriptions s ON s.workspace_id = i.workspace_id
				WHERE i.workspace_id = :workspace
				ON CONFLICT (asaas_subscription_id) DO NOTHING
				""")
			.param("workspace", workspaceId).param("until", retainUntil).update();
		jdbc.sql("DELETE FROM subscription_asaas_ids WHERE workspace_id = :workspace").param("workspace", workspaceId).update();
		jdbc.sql("DELETE FROM subscriptions WHERE workspace_id = :workspace").param("workspace", workspaceId).update();
	}

}
