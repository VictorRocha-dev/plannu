package com.yelvo.plannu.billing.internal.repositories;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The Asaas events already handled. The app role may add an event but not read it back (see V7).
 */
@Repository
public class BillingEventRepository {

	private final JdbcClient jdbc;

	BillingEventRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Stores the event; false when its id was already stored (a redelivery). */
	public boolean record(String id, String type, String payload) {
		return jdbc.sql("INSERT INTO billing_events (id, type, payload) VALUES (:id, :type, :payload) ON CONFLICT (id) DO NOTHING")
			.param("id", id).param("type", type).param("payload", payload).update() > 0;
	}

}
