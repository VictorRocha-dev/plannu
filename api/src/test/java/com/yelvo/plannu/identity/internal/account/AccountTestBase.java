package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.FakeBillingConfig;
import com.yelvo.plannu.billing.internal.PaymentBodies;
import com.yelvo.plannu.billing.internal.FakePaymentGateway;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.internal.repositories.UserAccountRepository;
import com.yelvo.plannu.identity.internal.services.AccountPurgeService;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.shared.files.FileStore;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Arrangement of the account tests: billing is on (a new account can only read), Asaas and Keycloak are fakes, "today" is set by
 * the test, and the database can be read and changed as its owner to arrange and to check what is really left after a deletion.
 */
@Import({ FakeBillingConfig.class, FakeAccountConfig.class })
@TestPropertySource(properties = {
	"plannu.billing.enabled=true",
	"plannu.account.deletion.protected-emails=Protected-Demo@Example.com, other@example.com" })
public abstract class AccountTestBase extends InvestmentsTestBase {

	protected static final byte[] PNG = { (byte) 0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4 };
	protected static final Duration WAIT = Duration.ofDays(7);
	protected static final Duration GRACE = Duration.ofMinutes(10);

	@Autowired
	protected PostgreSQLContainer postgres;
	@Autowired
	protected FakePaymentGateway asaas;
	@Autowired
	protected FakeIdentityRemover keycloak;
	@Autowired
	protected FakeAccountMailer mailer;
	@Autowired
	protected FlakyEraser flaky;
	@Autowired
	protected FlakyStep flakyStep;
	@Autowired
	protected AccountPurgeService purge;
	@Autowired
	protected SubscriptionService subscriptionAccess;
	@Autowired
	protected FileStore files;
	@Autowired
	protected UserAccountRepository accountRepository;

	@BeforeEach
	void resetFakes() throws SQLException {
		// The database is shared by the tests of a run: accounts that an earlier test left scheduled must not be taken by this one.
		execute("UPDATE users SET deletion_ref = NULL, deletion_requested_at = NULL, deletion_scheduled_for = NULL, purge_started_at = NULL, "
			+ "purge_retry_at = NULL, purge_attempts = 0, purge_last_error = NULL, identity_removed_at = NULL WHERE deletion_scheduled_for IS NOT NULL");
		asaas.reset();
		keycloak.reset();
		mailer.reset();
		flaky.failing = false;
		flakyStep.failing = false;
	}

	// ---- the database as its owner ----

	protected String one(String sql) throws SQLException {
		try (Connection c = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
				ResultSet rs = c.createStatement().executeQuery(sql)) {
			return rs.next() ? rs.getString(1) : null;
		}
	}

	protected long count(String sql) throws SQLException {
		return Long.parseLong(one(sql));
	}

	protected List<String> column(String sql) throws SQLException {
		List<String> values = new ArrayList<>();
		try (Connection c = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
				ResultSet rs = c.createStatement().executeQuery(sql)) {
			while (rs.next()) {
				values.add(rs.getString(1));
			}
		}
		return values;
	}

	protected void execute(String sql) throws SQLException {
		try (Connection c = DriverManager.getConnection(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword())) {
			c.createStatement().execute(sql);
		}
	}

	protected String subjectOf(ApiTestSupport api) throws Exception {
		return one("SELECT keycloak_subject FROM users WHERE id = '" + api.userId() + "'");
	}

	// ---- people ----

	/** A new person with full access (a courtesy account), so the test can write. */
	protected ApiTestSupport person() throws Exception {
		ApiTestSupport api = user();
		setSubscription(api, "COMP", null);
		return api;
	}

	/** Sets the subscription row of the person as the owner of the database would, and forgets the cached access. */
	protected void setSubscription(ApiTestSupport api, String status, LocalDate periodEnd) throws Exception {
		execute("UPDATE subscriptions SET status = '" + status + "', current_period_end = "
			+ (periodEnd == null ? "NULL" : "'" + periodEnd + "'") + " WHERE user_id = '" + api.userId() + "'");
		subscriptionAccess.invalidate(UUID.fromString(api.userId()));
	}

	protected static LocalDate today() {
		return LocalDate.now(ZoneOffset.ofHours(-3));
	}

	/** A person who subscribed (Asaas has a subscription for them) and whose paid period runs for 30 days. */
	protected ApiTestSupport subscriber() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/billing/subscribe", PaymentBodies.pix()).andExpect(status().isOk());
		setSubscription(api, "ACTIVE", today().plusDays(30));
		asaas.calls.clear();
		return api;
	}

	/** The reference of the deletion of the person (the only name it has in the audit line). */
	protected String refOf(ApiTestSupport api) throws SQLException, Exception {
		return one("SELECT deletion_ref FROM users WHERE id = '" + api.userId() + "'");
	}

	protected void requestDeletion(ApiTestSupport api) throws Exception {
		api.call(HttpMethod.DELETE, "/me").andExpect(status().isOk());
	}

	protected Instant clockNow() {
		return clock.instant();
	}

	/** Sets the clock to an exact instant. */
	protected void clockAt(String instant) {
		advance(Duration.between(clock.instant(), Instant.parse(instant)));
	}

	/** Moves the clock to the day the deletion is due. */
	protected void dueDate() {
		advance(WAIT);
	}

	/** The login is removed and the rows go: the two runs a deletion takes. */
	protected void runUntilDone() {
		dueDate();
		purge.runOnce();
		advance(GRACE.plusSeconds(1));
		purge.runOnce();
	}

	// ---- data in every table of the workspace ----

	/** The tables of a workspace: every table with a workspace_id. */
	protected List<String> tenantTables() throws SQLException {
		return column("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' "
			+ "AND column_name = 'workspace_id' ORDER BY 1");
	}

	protected long rowsOf(String table, String workspaceId) throws SQLException {
		return count("SELECT count(*) FROM " + table + " WHERE workspace_id = '" + workspaceId + "'");
	}

	/** What a person with real use leaves: a row in every table the API writes, and one attachment file. */
	protected String seed(ApiTestSupport api) throws Exception {
		String checking = account(api, "Checking");
		String savings = account(api, "Savings");
		String card = card(api, 4, 10, 500000);
		String parent = com.yelvo.plannu.reports.internal.ReportsTestBase.category(api, "Carro", "EXPENSE");
		String child = com.yelvo.plannu.reports.internal.ReportsTestBase.category(api, "Gasolina", "EXPENSE", parent);
		String tag = api.create("/tags", Map.of("name", "trip"));
		Map<String, Object> fuel = expense(checking, "Fuel", 12345, "2026-12-02");
		fuel.put("categoryId", child);
		fuel.put("tagIds", List.of(tag));
		String transaction = tx(api, fuel);
		api.perform(post("/transactions/" + transaction + "/attachments").contentType(MediaType.APPLICATION_OCTET_STREAM)
			.header("X-File-Name", "receipt.png").content(PNG)).andExpect(status().isCreated());
		tx(api, cardExpense(card, "Watch", 30000, "2026-12-11"));

		List<String> parts = saveBudget(api, standardBudget());
		api.call(HttpMethod.PUT, "/budget/months/2026-12", Map.of("totalCents", 900000, "amounts", Map.of(parts.get(0), 300000))).andExpect(status().isOk());
		api.call(HttpMethod.PUT, "/reserve", reserve(1000, List.of(savings))).andExpect(status().isOk());
		String appointment = api.create("/appointments", Map.of("title", "Aula", "date", "2026-12-04", "time", "19:00", "repeat", "WEEKLY"));
		api.call(HttpMethod.PUT, "/appointments/" + appointment + "/occurrences/2026-12-11", Map.of("done", true)).andExpect(status().isNoContent());
		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "ASC", "dailyBalance", true)).andExpect(status().isOk());

		String broker = broker(api);
		String investment = invest(api, stock(broker, "PETR4", buy("2026-12-01", 10000, 10.0, here())));
		addMove(api, investment, dividend("2026-12-10", 500, here()));
		String favorite = api.read(api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "VALE3", "name", "Vale")), "/id");
		String folder = api.create("/watchlist/folders", Map.of("name", "Tech"));
		api.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of(folder))).andExpect(status().isNoContent());

		String workspace = api.workspaceId();
		// The tables that only an import or a cancellation writes, arranged directly.
		execute("INSERT INTO statement_imports (workspace_id, source, file_name, account_id) VALUES ('" + workspace + "', 'OFX', 'extrato.ofx', '" + checking + "')");
		execute("INSERT INTO investment_imports (workspace_id, source, file_name, account_id) VALUES ('" + workspace + "', 'B3', 'b3.xlsx', NULL)");
		execute("INSERT INTO csv_presets (workspace_id, account_id, mapping) VALUES ('" + workspace + "', '" + checking + "', '{}')");
		execute("INSERT INTO cancellation_feedback (workspace_id, reason, comment) VALUES ('" + workspace + "', 'OTHER', 'Volto em breve')");
		return workspace;
	}

	/** Every table with a workspace_id that the seed filled, to prove the seed reaches them all before the proof of the erasure. */
	protected void assertEveryTableHasRows(String workspace, String... except) throws SQLException {
		List<String> empty = new ArrayList<>();
		for (String table : tenantTables()) {
			if (!List.of(except).contains(table) && rowsOf(table, workspace) == 0) {
				empty.add(table);
			}
		}
		assertThat(empty).as("tables the seed did not fill").isEmpty();
	}

}
