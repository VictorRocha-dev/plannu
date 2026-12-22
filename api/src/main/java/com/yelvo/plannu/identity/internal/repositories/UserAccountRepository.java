package com.yelvo.plannu.identity.internal.repositories;

import com.yelvo.plannu.identity.UserRef;
import com.yelvo.plannu.identity.internal.entities.UserAccount;
import com.yelvo.plannu.identity.internal.entities.DueDeletion;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The account of a person: terms, name and the deletion. Plain SQL on purpose, like IdentityRepository: users is closed to the
 * app role, so every call is a database function (see V11__account_lifecycle.sql) that takes the id of the person.
 */
@Repository
public class UserAccountRepository {

	public enum RestoreResult {
		RESTORED, NOT_SCHEDULED, TOO_LATE
	}

	private final JdbcClient jdbc;

	UserAccountRepository(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Optional<UserAccount> find(UUID userId) {
		return jdbc.sql("SELECT name, terms_version, terms_accepted_at, deletion_requested_at, deletion_scheduled_for, purge_started_at "
				+ "FROM identity_account(:user)")
			.param("user", userId).query(UserAccountRepository::account).optional();
	}

	public void rename(UUID userId, String name) {
		jdbc.sql("SELECT identity_rename(:user, :name)").param("user", userId).param("name", name).query((rs, row) -> 0).list();
	}

	/** @return true when this is the first acceptance of the person ever: the account has just been created */
	public boolean acceptTerms(UUID userId, String version, Instant at) {
		return jdbc.sql("SELECT identity_accept_terms(:user, :version, :at)").param("user", userId).param("version", version)
			.param("at", at.atOffset(java.time.ZoneOffset.UTC)).query(Boolean.class).single();
	}

	/** @return the date in force: the one given, or the earlier one when the deletion was already scheduled */
	public Instant scheduleDeletion(UUID userId, Instant now, Instant scheduledFor) {
		return jdbc.sql("SELECT identity_schedule_deletion(:user, :now, :scheduled)").param("user", userId)
			.param("now", utc(now)).param("scheduled", utc(scheduledFor))
			.query((rs, row) -> rs.getObject(1, java.time.OffsetDateTime.class).toInstant()).single();
	}

	public RestoreResult restore(UUID userId) {
		return RestoreResult.valueOf(jdbc.sql("SELECT identity_restore(:user)").param("user", userId).query(String.class).single());
	}

	public List<DueDeletion> claimDue(Instant now, int limit, long leaseSeconds) {
		return jdbc.sql("SELECT user_id, keycloak_subject, email, name, personal_workspace_id, deletion_ref, attempts, identity_removed_at "
				+ "FROM identity_claim_due_deletions(:now, :limit, :lease)")
			.param("now", utc(now)).param("limit", limit).param("lease", (int) leaseSeconds)
			.query(UserAccountRepository::due).list();
	}

	public List<UUID> workspacesToErase(UUID userId) {
		return jdbc.sql("SELECT identity_workspaces_to_erase(:user)").param("user", userId)
			.query((rs, row) -> rs.getObject(1, UUID.class)).list();
	}

	public void markIdentityRemoved(UUID userId, Instant now, Instant retryAt) {
		jdbc.sql("SELECT identity_mark_identity_removed(:user, :now, :retry)").param("user", userId).param("now", utc(now))
			.param("retry", utc(retryAt)).query((rs, row) -> 0).list();
	}

	public void recordFailure(UUID userId, String error, Instant retryAt) {
		jdbc.sql("SELECT identity_record_purge_failure(:user, :error, :retry)").param("user", userId).param("error", error)
			.param("retry", utc(retryAt)).query((rs, row) -> 0).list();
	}

	/** @return the id of the audit line, or empty when the account was already gone */
	public Optional<UUID> finishDeletion(UUID userId, Instant now) {
		return jdbc.sql("SELECT identity_finish_deletion(:user, :now)").param("user", userId).param("now", utc(now))
			.query((rs, row) -> rs.getObject(1, UUID.class)).optional().filter(java.util.Objects::nonNull);
	}

	private static java.time.OffsetDateTime utc(Instant instant) {
		return instant.atOffset(java.time.ZoneOffset.UTC);
	}

	private static Instant instant(ResultSet rs, String column) throws SQLException {
		java.time.OffsetDateTime value = rs.getObject(column, java.time.OffsetDateTime.class);
		return value == null ? null : value.toInstant();
	}

	private static UserAccount account(ResultSet rs, int row) throws SQLException {
		return new UserAccount(rs.getString("name"), rs.getString("terms_version"), instant(rs, "terms_accepted_at"),
			instant(rs, "deletion_requested_at"), instant(rs, "deletion_scheduled_for"), instant(rs, "purge_started_at"));
	}

	private static DueDeletion due(ResultSet rs, int row) throws SQLException {
		UUID workspace = rs.getObject("personal_workspace_id", UUID.class);
		return new DueDeletion(new UserRef(rs.getObject("user_id", UUID.class), rs.getString("email"), rs.getString("name"), workspace),
			rs.getString("keycloak_subject"), rs.getObject("deletion_ref", UUID.class), rs.getInt("attempts"),
			instant(rs, "identity_removed_at"));
	}

}
