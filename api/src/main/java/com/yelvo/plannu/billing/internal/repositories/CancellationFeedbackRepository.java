package com.yelvo.plannu.billing.internal.repositories;

import com.yelvo.plannu.billing.CancelReason;
import com.yelvo.plannu.billing.Plan;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * What people say when they cancel (see V15). The owner of the server reads it in the admin panel, through a function that does not
 * say who wrote it. Runs in a transaction scoped to the workspace of the subscription.
 */
@Repository
public class CancellationFeedbackRepository {

	private final JdbcClient jdbc;

	CancellationFeedbackRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public void add(UUID workspaceId, Plan plan, CancelReason reason, String comment) {
		jdbc.sql("INSERT INTO cancellation_feedback (workspace_id, plan, reason, comment) VALUES (:workspace, :plan, :reason, :comment)")
			.param("workspace", workspaceId).param("plan", plan == null ? null : plan.name())
			.param("reason", reason == null ? null : reason.name()).param("comment", comment).update();
	}

	public void deleteAll(UUID workspaceId) {
		jdbc.sql("DELETE FROM cancellation_feedback WHERE workspace_id = :workspace").param("workspace", workspaceId).update();
	}

}
