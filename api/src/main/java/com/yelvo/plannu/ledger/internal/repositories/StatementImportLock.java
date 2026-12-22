package com.yelvo.plannu.ledger.internal.repositories;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Serializes the statement commits that go to the same account or card. A PostgreSQL advisory lock held until the
 * transaction ends: nothing is stored, no table is locked, and the key is the id of the target (unique across workspaces).
 * Why not a UNIQUE index on the import key: two real purchases can share it (a bank that repeats a FITID, a person who keeps a
 * row the preview marked as already there), so the database cannot tell a double submit from them.
 */
@Repository
public class StatementImportLock {

	private final JdbcClient jdbc;

	StatementImportLock(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** Waits until no other transaction holds the target, then holds it until this transaction commits or rolls back. */
	public void acquire(UUID targetId) {
		jdbc.sql("select 1 from (select pg_advisory_xact_lock(hashtextextended(:key, 0))) as locked")
			.param("key", "statement-import:" + targetId).query(Integer.class).single();
	}

}
