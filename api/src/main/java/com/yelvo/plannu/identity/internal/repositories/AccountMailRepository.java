package com.yelvo.plannu.identity.internal.repositories;

import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** What keeps an account e-mail from going out twice, and the cleaning of the e-mails that never could. */
@Repository
public class AccountMailRepository {

	private final JdbcClient jdbc;

	AccountMailRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** @return true when this call is the one that owns the e-mail; false when it was already taken (sent, or being sent) */
	public boolean claim(UUID eventId, String kind, Instant now) {
		return jdbc.sql("INSERT INTO account_mail_sent (event_id, kind, sent_at) VALUES (:id, :kind, :at) ON CONFLICT DO NOTHING")
			.param("id", eventId).param("kind", kind).param("at", now.atOffset(java.time.ZoneOffset.UTC)).update() == 1;
	}

	/** Gives the e-mail back after the server refused it, so the next attempt can send it. */
	public void release(UUID eventId) {
		jdbc.sql("DELETE FROM account_mail_sent WHERE event_id = :id").param("id", eventId).update();
	}

	/** Drops the e-mails that still failed after the limit, so an address does not stay in the event registry. */
	public int dropUnsentOlderThan(String eventType, Instant cutoff) {
		return jdbc.sql("DELETE FROM event_publication WHERE completion_date IS NULL AND event_type = :type AND publication_date < :cutoff")
			.param("type", eventType).param("cutoff", cutoff.atOffset(java.time.ZoneOffset.UTC)).update();
	}

}
