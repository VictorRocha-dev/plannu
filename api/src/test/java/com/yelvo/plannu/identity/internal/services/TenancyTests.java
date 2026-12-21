package com.yelvo.plannu.identity.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.identity.internal.entities.ProbeNote;
import com.yelvo.plannu.identity.internal.repositories.IdentityRepository;
import com.yelvo.plannu.identity.internal.repositories.ProbeNoteRepository;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The two layers of tenant isolation: Hibernate's @TenantId filter and Postgres Row Level Security.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class TenancyTests {

	@Autowired
	private DataSource appDataSource;
	@Autowired
	private IdentityRepository identity;
	@Autowired
	private RequestIdentityContext context;
	@Autowired
	private ProbeNoteRepository notes;
	@Autowired
	private JdbcClient jdbc;
	@Autowired
	private PlatformTransactionManager txManager;

	private UUID newWorkspace() {
		return identity.provisionUser("tenancy-" + UUID.randomUUID(), "t@example.com", "T").personalWorkspaceId();
	}

	/** Reads as plannu_app with the given app.workspace_id (null: never set), the way a leaked connection would. */
	private long membersVisible(String workspaceSetting) throws SQLException {
		try (Connection c = appDataSource.getConnection()) {
			c.setAutoCommit(false);
			if (workspaceSetting != null) {
				try (PreparedStatement set = c.prepareStatement("SELECT set_config('app.workspace_id', ?, true)")) {
					set.setString(1, workspaceSetting);
					set.execute();
				}
			}
			try (ResultSet rs = c.createStatement().executeQuery("SELECT count(*) FROM workspace_members")) {
				rs.next();
				long count = rs.getLong(1);
				c.rollback();
				return count;
			}
		}
	}

	@Test
	void appRoleIsNeitherOwnerNorBypassingRls() {
		assertThat(jdbc.sql("SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user")
			.query(Boolean.class).single()).isFalse();
	}

	@Test
	void rlsShowsOnlyTheCurrentWorkspaceRows() throws Exception {
		UUID a = newWorkspace();
		UUID b = newWorkspace();

		assertThat(membersVisible(a.toString())).isEqualTo(1);
		assertThat(membersVisible(b.toString())).isEqualTo(1);
		assertThat(membersVisible(null)).isZero();
		assertThat(membersVisible("")).isZero();
	}

	@Test
	void rlsRefusesWritesToAnotherWorkspace() throws Exception {
		var userOfA = identity.provisionUser("writer-" + UUID.randomUUID(), "w@example.com", "W");
		UUID other = newWorkspace();

		try (Connection c = appDataSource.getConnection()) {
			c.setAutoCommit(false);
			c.createStatement().execute("SELECT set_config('app.workspace_id', '" + userOfA.personalWorkspaceId() + "', true)");
			assertThatThrownBy(() -> c.createStatement().execute("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('"
				+ other + "', '" + userOfA.user().id() + "', 'MEMBER')"))
				.isInstanceOf(SQLException.class).hasMessageContaining("row-level security");
			c.rollback();
		}
	}

	@Test
	void appRoleCannotReadUsersDirectly() {
		assertThatThrownBy(() -> jdbc.sql("SELECT * FROM users").query().listOfRows())
			.hasMessageContaining("permission denied");
	}

	private <T> T inWorkspace(UUID workspace, java.util.function.Supplier<T> work) {
		TransactionTemplate tx = new TransactionTemplate(txManager);
		return context.callInTenant(workspace, () -> tx.execute(status -> work.get()));
	}

	@Test
	void tenantIdFillsAndFiltersEntitiesAndRlsAgreesInsideTheSameTransaction() {
		UUID a = newWorkspace();
		UUID b = newWorkspace();

		inWorkspace(a, () -> notes.save(new ProbeNote("from A")));
		inWorkspace(b, () -> notes.save(new ProbeNote("from B")));

		java.util.List<ProbeNote> seenByA = inWorkspace(a, () -> notes.findAll());
		assertThat(seenByA).extracting(n -> n.text).containsExactly("from A");
		assertThat(seenByA.get(0).workspaceId).isEqualTo(a);
		// Raw SQL skips Hibernate's filter: only the database policy is left, and it must hide A's row from B.
		java.util.List<String> rawSeenByB = inWorkspace(b, () -> jdbc.sql("SELECT text FROM probe_note").query(String.class).list());
		assertThat(rawSeenByB).containsExactly("from B");
	}

	@Test
	void withoutAWorkspaceNothingIsVisibleAndInsertsAreRefused() {
		TransactionTemplate tx = new TransactionTemplate(txManager);
		inWorkspace(newWorkspace(), () -> notes.save(new ProbeNote("mine")));

		java.util.List<ProbeNote> viaHibernate = tx.execute(s -> notes.findAll());
		java.util.List<String> viaSql = tx.execute(s -> jdbc.sql("SELECT text FROM probe_note").query(String.class).list());
		assertThat(viaHibernate).isEmpty();
		assertThat(viaSql).isEmpty();
		assertThatThrownBy(() -> tx.execute(s -> notes.save(new ProbeNote("orphan")))).isInstanceOf(Exception.class);
	}

}
