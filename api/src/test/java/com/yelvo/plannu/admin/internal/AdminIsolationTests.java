package com.yelvo.plannu.admin.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.BillingTestBase;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.PlatformTransactionManager;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * What the database guarantees on its own, below the HTTP layer: the app role (what a leak through the app would run as)
 * sees no other workspace and no user, the admin functions are the only door across workspaces, they answer counts and dates
 * only, and PUBLIC cannot use them. Also the subscription row and the last access that provisioning writes.
 */
class AdminIsolationTests extends BillingTestBase {

	private static final List<String> FUNCTIONS = List.of("admin_subscription_counts()", "admin_periods_ending(integer)",
		"admin_signups_per_day(integer)", "admin_list_users(text,text,boolean,integer,integer)", "billing_workspace_of_asaas_subscription(text)", "billing_workspace_of_user(uuid)",
		"billing_courtesy_ends(text)", "admin_courtesy_grants()", "admin_courtesy_grant(text,text,date,text)", "admin_courtesy_revoke(uuid)",
		"admin_cancellation_feedback(integer)");

	@Autowired
	private JdbcClient app;
	@Autowired
	private Environment env;
	@Autowired
	private PlatformTransactionManager txManager;

	private Connection owner() throws Exception {
		return DriverManager.getConnection(env.getProperty("spring.datasource.url"), "plannu_owner", "owner");
	}

	@Test
	void theAppRoleCannotReadPeopleOrAnotherAccountsBillingWithPlainSql() throws Exception {
		ApiTestSupport someone = user();
		someone.call(HttpMethod.GET, "/me").andExpect(status().isOk());

		assertThatThrownBy(() -> app.sql("SELECT count(*) FROM users").query(Long.class).single()).hasMessageContaining("permission denied");
		assertThatThrownBy(() -> app.sql("SELECT payload FROM billing_events").query(String.class).list()).hasMessageContaining("permission denied");
		assertThatThrownBy(() -> app.sql("UPDATE users SET last_seen_at = now()").update()).hasMessageContaining("permission denied");
		for (String table : List.of("subscriptions", "subscription_asaas_ids", "cancellation_feedback", "transactions", "attachments", "accounts", "workspaces")) {
			// Outside a workspace Row Level Security hides every row, even though the rows are there.
			assertThat(app.sql("SELECT count(*) FROM " + table).query(Long.class).single()).as(table).isZero();
		}
	}

	@Test
	void insideAWorkspaceTheAppRoleSeesOnlyItsOwnSubscription() throws Exception {
		ApiTestSupport a = user();
		ApiTestSupport b = user();
		UUID workspaceA = UUID.fromString(a.workspaceId());
		b.call(HttpMethod.GET, "/me").andExpect(status().isOk());

		Long seen = scope(workspaceA, () -> new TransactionTemplate(txManager).execute(
			status -> app.sql("SELECT count(*) FROM subscriptions").query(Long.class).single()));

		assertThat(seen).isEqualTo(1);
	}

	private <T> T scope(UUID workspace, java.util.function.Supplier<T> work) {
		return scopeBean.callIn(workspace, work);
	}

	@Autowired
	private com.yelvo.plannu.identity.WorkspaceScope scopeBean;

	@Test
	void theFunctionsAreTheOnlyWayAcrossWorkspacesAndPublicCannotUseThem() {
		user();
		for (String function : FUNCTIONS) {
			assertThat(app.sql("SELECT has_function_privilege('public', '" + function + "', 'EXECUTE')").query(Boolean.class).single())
				.as("PUBLIC on " + function).isFalse();
			assertThat(app.sql("SELECT has_function_privilege('plannu_app', '" + function + "', 'EXECUTE')").query(Boolean.class).single())
				.as("app on " + function).isTrue();
			assertThat(app.sql("SELECT prosecdef FROM pg_proc WHERE oid = '" + function + "'::regprocedure").query(Boolean.class).single())
				.as("definer " + function).isTrue();
			assertThat(app.sql("SELECT array_to_string(proconfig, ',') FROM pg_proc WHERE oid = '" + function + "'::regprocedure").query(String.class).single())
				.as("search_path " + function).contains("search_path=public, pg_temp");
		}
		assertThat(app.sql("SELECT count(*) FROM admin_list_users('', 'name', false, 1000, 0)").query(Long.class).single()).isPositive();
	}

	@Test
	void theAdminFunctionsReturnNoAmountBalanceDescriptionFileNameOrCpf() {
		List<String> results = app.sql("SELECT pg_get_function_result(p.oid) FROM pg_proc p WHERE p.proname LIKE 'admin\\_%' OR p.proname LIKE 'billing\\_%'")
			.query(String.class).list();

		assertThat(results).hasSize(FUNCTIONS.size());
		for (String result : results) {
			assertThat(result.toLowerCase()).as(result).doesNotContainPattern("amount|cents|balance|description|file|cpf|storage|mime|note|title");
		}
	}

	@Test
	void provisioningStartsWithoutASubscriptionAndTouchesTheLastAccessAtMostOncePerHour() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
		UUID userId = UUID.fromString(api.userId());

		try (Connection owner = owner()) {
			// Read through the owner policy: the owner sees subscriptions only because of it.
			assertThat(scalar(owner, "SELECT s.status || '/' || (s.current_period_end IS NULL) FROM subscriptions s WHERE s.user_id = ?", userId))
				.isEqualTo("NONE/true");
			Object first = scalar(owner, "SELECT last_seen_at FROM users WHERE id = ?", userId);
			assertThat(first).isNotNull();

			api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
			assertThat(scalar(owner, "SELECT last_seen_at FROM users WHERE id = ?", userId)).isEqualTo(first);

			try (PreparedStatement old = owner.prepareStatement("UPDATE users SET last_seen_at = now() - interval '2 hours' WHERE id = ?")) {
				old.setObject(1, userId);
				old.executeUpdate();
			}
			api.call(HttpMethod.GET, "/me").andExpect(status().isOk());
			Object after = scalar(owner, "SELECT now() - last_seen_at < interval '1 minute' FROM users WHERE id = ?", userId);
			assertThat(after).isEqualTo(true);
		}
	}

	private static Object scalar(Connection connection, String sql, UUID id) throws Exception {
		try (PreparedStatement statement = connection.prepareStatement(sql)) {
			if (id != null) {
				statement.setObject(1, id);
			}
			try (ResultSet rs = statement.executeQuery()) {
				rs.next();
				return rs.getObject(1);
			}
		}
	}

}
