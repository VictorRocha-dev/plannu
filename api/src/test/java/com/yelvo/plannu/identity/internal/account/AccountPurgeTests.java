package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import com.yelvo.plannu.identity.internal.entities.DueDeletion;
import com.yelvo.plannu.identity.internal.services.AccountPurgeService;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The job that deletes what is due: what it removes, what it keeps, what it does when something is down or crashes, and that two
 * of it never work on the same account.
 */
class AccountPurgeTests extends AccountTestBase {

	@Autowired
	private PlatformTransactionManager transactionManager;

	private static final AccountPurgeService.Run NOTHING = new AccountPurgeService.Run(0, 0, 0, 0);

	private Map<String, Long> snapshot(String workspace) throws Exception {
		Map<String, Long> counts = new LinkedHashMap<>();
		for (String table : tenantTables()) {
			counts.put(table, rowsOf(table, workspace));
		}
		return counts;
	}

	/** How many tables of the whole database hold the text anywhere in a row (a deleted person must leave no trace). */
	private long tracesOf(String needle) throws Exception {
		long found = 0;
		for (String table : column("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' "
				+ "AND table_type = 'BASE TABLE' AND table_name <> 'flyway_schema_history'")) {
			found += count("SELECT count(*) FROM \"" + table + "\" t WHERE t::text LIKE '%" + needle.replace("'", "''") + "%'");
		}
		return found;
	}

	// ---- what it deletes ----

	@Test
	void deletesEverythingOfThePersonAndNothingOfAnyoneElse() throws Exception {
		ApiTestSupport leaving = person();
		ApiTestSupport staying = person();
		String workspace = seed(leaving);
		String otherWorkspace = seed(staying);
		assertEveryTableHasRows(workspace, "subscription_asaas_ids", "probe_note");
		String subject = subjectOf(leaving);
		String userId = leaving.userId();
		List<String> keys = column("SELECT storage_key FROM attachments WHERE workspace_id = '" + workspace + "'");
		List<String> otherKeys = column("SELECT storage_key FROM attachments WHERE workspace_id = '" + otherWorkspace + "'");
		Map<String, Long> others = snapshot(otherWorkspace);
		assertThat(keys).hasSize(1);
		assertThat(files.get(keys.get(0))).isPresent();
		requestDeletion(leaving);

		// Before the date nothing happens, and a run is a no-op.
		assertThat(purge.runOnce()).isEqualTo(NOTHING);
		assertThat(keycloak.removed).isEmpty();

		// On the date the login goes first, and the data waits for the tokens it issued to expire.
		dueDate();
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 1, 0));
		assertThat(keycloak.removed).containsExactly(subject);
		assertThat(rowsOf("transactions", workspace)).isPositive();
		assertThat(files.get(keys.get(0))).isPresent();
		leaving.call(HttpMethod.GET, "/me").andExpect(status().isOk()).andExpect(jsonPath("$.account.state").value("DELETING"));
		leaving.call(HttpMethod.GET, "/accounts").andExpect(status().isForbidden());
		assertThat(purge.runOnce()).isEqualTo(NOTHING);

		advance(GRACE.plusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 1, 0, 0));

		for (String table : tenantTables()) {
			assertThat(rowsOf(table, workspace)).as(table).isZero();
		}
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isZero();
		assertThat(count("SELECT count(*) FROM workspaces WHERE id = '" + workspace + "'")).isZero();
		assertThat(count("SELECT count(*) FROM workspace_members WHERE user_id = '" + userId + "'")).isZero();
		assertThat(files.get(keys.get(0))).isEmpty();
		assertThat(tracesOf(subject)).isZero();
		assertThat(tracesOf(userId)).as("the user id is not left in any row either").isZero();

		// The other person has every row and every file.
		assertThat(snapshot(otherWorkspace)).isEqualTo(others);
		assertThat(files.get(otherKeys.get(0))).isPresent();
		staying.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());

		// And a run after the end has nothing left to do.
		assertThat(purge.runOnce()).isEqualTo(NOTHING);
	}

	@Test
	void theAuditLineSaysWhenAndHowManyAndNeverWho() throws Exception {
		ApiTestSupport api = person();
		String subject = subjectOf(api);
		today("2026-12-14");
		requestDeletion(api);
		String ref = refOf(api);

		runUntilDone();

		assertThat(count("SELECT count(*) FROM account_deletion_audit WHERE id = '" + ref + "'")).isEqualTo(1);
		assertThat(one("SELECT to_char(requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS') || ' ' || to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS') "
			+ "|| ' ' || attempts || ' ' || workspaces_erased || ' ' || workspaces_handed_over FROM account_deletion_audit WHERE id = '" + ref + "'"))
			.isEqualTo("2026-12-14T15:00:00 2026-12-21T15:10:01 2 1 0");
		assertThat(column("SELECT column_name FROM information_schema.columns WHERE table_name = 'account_deletion_audit' ORDER BY ordinal_position"))
			.containsExactly("id", "requested_at", "completed_at", "attempts", "workspaces_erased", "workspaces_handed_over");
		assertThat(tracesOf(subject)).isZero();
	}

	@Test
	void anAccountThatWasRestoredIsNeverTaken() throws Exception {
		ApiTestSupport api = person();
		requestDeletion(api);
		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk());

		dueDate();

		assertThat(purge.runOnce()).isEqualTo(NOTHING);
		assertThat(keycloak.removed).isEmpty();
		api.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
	}

	// ---- what it keeps ----

	@Test
	void keepsOnlyTheChargesTheLawRequiresWithNoNameEmailOrLinkToTheAccount() throws Exception {
		ApiTestSupport api = subscriber();
		api.call(HttpMethod.PATCH, "/me", Map.of("name", "Ana Maria Souza")).andExpect(status().isOk());
		String subject = subjectOf(api);
		String userId = api.userId();
		String workspace = api.workspaceId();
		String subscription = one("SELECT asaas_subscription_id FROM subscriptions WHERE user_id = '" + userId + "'");
		String customer = one("SELECT asaas_customer_id FROM subscriptions WHERE user_id = '" + userId + "'");
		requestDeletion(api);

		runUntilDone();

		assertThat(count("SELECT count(*) FROM subscriptions WHERE workspace_id = '" + workspace + "'")).isZero();
		assertThat(count("SELECT count(*) FROM subscription_asaas_ids WHERE workspace_id = '" + workspace + "'")).isZero();
		assertThat(column("SELECT asaas_subscription_id || ' ' || asaas_customer_id || ' ' || plan || ' ' || charge_cents || ' ' || last_status || ' ' || period_end || ' ' || retain_until FROM billing_retained_records"))
			.contains(subscription + " " + customer + " MONTHLY 1990 CANCELED " + today().plusDays(30) + " 2031-12-21");
		assertThat(column("SELECT column_name FROM information_schema.columns WHERE table_name = 'billing_retained_records' ORDER BY ordinal_position"))
			.containsExactly("id", "asaas_subscription_id", "asaas_customer_id", "plan", "charge_cents", "last_status", "period_end", "erased_at", "retain_until");
		assertThat(tracesOf(subject)).isZero();
		assertThat(tracesOf("Ana Maria Souza")).isZero();
		assertThat(tracesOf(userId)).isZero();
	}

	@Test
	void aLateAsaasEventOfADeletedAccountIsAcknowledgedAndChangesNothing() throws Exception {
		ApiTestSupport api = subscriber();
		String subscription = one("SELECT asaas_subscription_id FROM subscriptions WHERE user_id = '" + api.userId() + "'");
		requestDeletion(api);
		runUntilDone();
		long retained = count("SELECT count(*) FROM billing_retained_records");

		String body = "{\"id\":\"evt_late\",\"event\":\"PAYMENT_CONFIRMED\",\"payment\":{\"id\":\"pay_x\",\"subscription\":\"" + subscription + "\",\"value\":19.9}}";
		mvc.perform(post("/billing/webhook").contentType(MediaType.APPLICATION_JSON).content(body)
			.header("asaas-access-token", "webhook-test-token-0123456789-abcdefgh")).andExpect(status().isOk());

		assertThat(count("SELECT count(*) FROM subscriptions WHERE asaas_subscription_id = '" + subscription + "'")).isZero();
		assertThat(count("SELECT count(*) FROM billing_retained_records")).isEqualTo(retained);
	}

	// ---- when something is down ----

	@Test
	void keycloakBeingDownLeavesARecordAndTriesAgainWithGrowingWaits() throws Exception {
		ApiTestSupport api = person();
		String workspace = seed(api);
		String userId = api.userId();
		requestDeletion(api);
		dueDate();
		keycloak.down = true;

		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 0, 1));
		assertThat(one("SELECT purge_last_error || ' ' || purge_attempts FROM users WHERE id = '" + userId + "'")).isEqualTo("IdentityProviderException 1");
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "' AND identity_removed_at IS NULL")).isEqualTo(1);
		assertThat(rowsOf("transactions", workspace)).isPositive();
		// Not again at once.
		assertThat(purge.runOnce()).isEqualTo(NOTHING);

		advance(Duration.ofMinutes(5).plusSeconds(1));
		assertThat(purge.runOnce().failed()).isEqualTo(1);
		assertThat(one("SELECT purge_attempts FROM users WHERE id = '" + userId + "'")).isEqualTo("2");
		// The second wait is twice the first.
		advance(Duration.ofMinutes(10).minusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(NOTHING);
		keycloak.down = false;
		advance(Duration.ofSeconds(2));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 1, 0));
		assertThat(one("SELECT coalesce(purge_last_error, 'none') FROM users WHERE id = '" + userId + "'")).isEqualTo("none");

		advance(GRACE.plusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 1, 0, 0));
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isZero();
	}

	@Test
	void asaasBeingDownWhenTheDataIsDueLeavesARecordAndTriesAgain() throws Exception {
		ApiTestSupport api = subscriber();
		String userId = api.userId();
		requestDeletion(api);
		// A subscription that is live in Asaas again (it should not be): the job stops it too, and does not go on while it cannot.
		execute("UPDATE subscriptions SET status = 'ACTIVE', asaas_subscription_id = 'sub_again' WHERE user_id = '" + userId + "'");
		subscriptionAccess.invalidate(UUID.fromString(userId));
		asaas.failure = new AsaasException(AsaasException.Kind.NETWORK, "down", 0, List.of(), null);
		dueDate();

		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 0, 1));
		assertThat(one("SELECT purge_last_error FROM users WHERE id = '" + userId + "'")).isEqualTo("ProblemException");
		assertThat(keycloak.removed).isEmpty();

		asaas.failure = null;
		asaas.calls.clear();
		advance(Duration.ofMinutes(5).plusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 1, 0));
		assertThat(asaas.calls).contains("cancelSubscription:sub_again");
		assertThat(one("SELECT status FROM subscriptions WHERE user_id = '" + userId + "'")).isEqualTo("CANCELED");
	}

	@Test
	void aStepThatBreaksUnexpectedlyAtRequestTimeRefusesAndSchedulesNothing() throws Exception {
		ApiTestSupport api = person();
		flakyStep.failing = true;

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isServiceUnavailable());

		assertThat(one("SELECT count(*) FROM users WHERE id = '" + api.userId() + "' AND deletion_scheduled_for IS NOT NULL")).isEqualTo("0");
	}

	// ---- crashes ----

	@Test
	void aFailureAfterOtherModulesAlreadyErasedKeepsTheRecordAndFinishesLater() throws Exception {
		ApiTestSupport api = person();
		String workspace = seed(api);
		String userId = api.userId();
		requestDeletion(api);
		dueDate();
		purge.runOnce();
		advance(GRACE.plusSeconds(1));
		flaky.failing = true;

		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 0, 1));

		// The modules before the broken one are done, and the account row that says so is still there with the reason.
		assertThat(rowsOf("transactions", workspace)).isZero();
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isEqualTo(1);
		assertThat(one("SELECT purge_last_error FROM users WHERE id = '" + userId + "'")).isEqualTo("IllegalStateException");
		api.call(HttpMethod.GET, "/accounts").andExpect(status().isForbidden());

		flaky.failing = false;
		advance(Duration.ofMinutes(10).plusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 1, 0, 0));
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isZero();
		assertThat(count("SELECT count(*) FROM workspaces WHERE id = '" + workspace + "'")).isZero();
	}

	@Test
	void aRunThatCrashedIsResumedOnceItsLeaseEnds() throws Exception {
		ApiTestSupport api = person();
		String userId = api.userId();
		requestDeletion(api);
		dueDate();
		// A run that took the account and died before doing anything.
		assertThat(accountRepository.claimDue(clockNow(), 20, 900)).hasSize(1);

		assertThat(purge.runOnce()).isEqualTo(NOTHING);
		advance(Duration.ofMinutes(15).plusSeconds(1));
		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 0, 1, 0));
		advance(GRACE.plusSeconds(1));
		assertThat(purge.runOnce().finished()).isEqualTo(1);
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isZero();
	}

	@Test
	void aRunThatDiedHalfwayThroughTheRowsIsResumedWithoutDoingAnythingTwice() throws Exception {
		ApiTestSupport api = person();
		String workspace = seed(api);
		requestDeletion(api);
		dueDate();
		purge.runOnce();
		advance(GRACE.plusSeconds(1));
		// What a crashed run left: the files of the attachments already deleted, and the rows of one table.
		for (String key : column("SELECT storage_key FROM attachments WHERE workspace_id = '" + workspace + "'")) {
			files.delete(key);
		}
		execute("DELETE FROM transaction_tags WHERE workspace_id = '" + workspace + "'");

		assertThat(purge.runOnce()).isEqualTo(new AccountPurgeService.Run(1, 1, 0, 0));

		assertThat(count("SELECT count(*) FROM workspaces WHERE id = '" + workspace + "'")).isZero();
		assertThat(keycloak.removed).hasSize(1);
	}

	@Test
	void twoRunsAtTheSameTimeTakeDifferentAccounts() throws Exception {
		List<String> ids = new ArrayList<>();
		for (int i = 0; i < 6; i++) {
			ApiTestSupport api = person();
			requestDeletion(api);
			ids.add(api.userId());
		}
		dueDate();

		List<DueDeletion> mine = new TransactionTemplate(transactionManager).execute(status -> {
			// The first run has taken three and has not finished: a second one starting now must not wait for it nor take the same.
			List<DueDeletion> first = accountRepository.claimDue(clockNow(), 3, 900);
			List<DueDeletion> second = CompletableFuture.supplyAsync(() -> accountRepository.claimDue(clockNow(), 3, 900)).join();
			assertThat(first).hasSize(3);
			assertThat(second).hasSize(3);
			assertThat(second).extracting(d -> d.user().id()).doesNotContainAnyElementsOf(first.stream().map(d -> d.user().id()).toList());
			List<DueDeletion> all = new ArrayList<>(first);
			all.addAll(second);
			return all;
		});

		assertThat(mine).extracting(d -> d.user().id().toString()).containsExactlyInAnyOrderElementsOf(ids);
	}

	// ---- shared workspaces ----

	private String join(String workspace, ApiTestSupport member, String role) throws Exception {
		execute("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('" + workspace + "', '" + member.userId() + "', '" + role + "')");
		return member.userId();
	}

	@Test
	void aWorkspaceSharedWithOthersStaysWithThemAndTheLastOwnerHandsItOver() throws Exception {
		ApiTestSupport leaving = person();
		String workspace = seed(leaving);
		List<String> keys = column("SELECT storage_key FROM attachments WHERE workspace_id = '" + workspace + "'");
		long transactions = rowsOf("transactions", workspace);
		String leavingId = leaving.userId();
		// Two members: the older account (created first) must become the owner, not the one who joined first.
		ApiTestSupport older = user();
		older.userId();
		ApiTestSupport younger = user();
		younger.userId();
		String youngerId = join(workspace, younger, "MEMBER");
		String olderId = join(workspace, older, "MEMBER");
		requestDeletion(leaving);
		String ref = refOf(leaving);

		runUntilDone();

		// The workspace and everything in it is still there, with an owner.
		assertThat(rowsOf("transactions", workspace)).isEqualTo(transactions);
		assertThat(files.get(keys.get(0))).isPresent();
		assertThat(one("SELECT role FROM workspace_members WHERE workspace_id = '" + workspace + "' AND user_id = '" + olderId + "'")).isEqualTo("OWNER");
		assertThat(one("SELECT role FROM workspace_members WHERE workspace_id = '" + workspace + "' AND user_id = '" + youngerId + "'")).isEqualTo("MEMBER");
		assertThat(count("SELECT count(*) FROM workspace_members WHERE workspace_id = '" + workspace + "' AND role = 'OWNER'")).isEqualTo(1);
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + leavingId + "'")).isZero();
		assertThat(one("SELECT workspaces_erased || ' ' || workspaces_handed_over FROM account_deletion_audit WHERE id = '" + ref + "'")).isEqualTo("0 1");
		// The new owner can read it.
		older.perform(get("/accounts").header("X-Workspace-Id", workspace)).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.name == 'Checking')]").exists());
		// The deleted person's own subscription is gone all the same (its record was kept stripped).
		assertThat(count("SELECT count(*) FROM subscriptions WHERE workspace_id = '" + workspace + "'")).isZero();
	}

	@Test
	void anotherOwnerKeepsTheWorkspaceAndNobodyIsPromoted() throws Exception {
		ApiTestSupport leaving = person();
		String workspace = leaving.workspaceId();
		ApiTestSupport coOwner = user();
		ApiTestSupport member = user();
		join(workspace, member, "MEMBER");
		String coOwnerId = join(workspace, coOwner, "OWNER");
		requestDeletion(leaving);

		runUntilDone();

		assertThat(column("SELECT user_id || ':' || role FROM workspace_members WHERE workspace_id = '" + workspace + "' ORDER BY role"))
			.hasSize(2).contains(coOwnerId + ":OWNER");
		assertThat(count("SELECT count(*) FROM workspace_members WHERE workspace_id = '" + workspace + "' AND role = 'OWNER'")).isEqualTo(1);
	}

	@Test
	void leavingAWorkspaceOfSomeoneElseOnlyRemovesTheMembership() throws Exception {
		ApiTestSupport host = person();
		String hostWorkspace = seed(host);
		ApiTestSupport leaving = person();
		String own = seed(leaving);
		join(hostWorkspace, leaving, "MEMBER");
		long hostRows = rowsOf("transactions", hostWorkspace);
		requestDeletion(leaving);

		runUntilDone();

		assertThat(count("SELECT count(*) FROM workspace_members WHERE workspace_id = '" + hostWorkspace + "'")).isEqualTo(1);
		assertThat(one("SELECT role FROM workspace_members WHERE workspace_id = '" + hostWorkspace + "'")).isEqualTo("OWNER");
		assertThat(rowsOf("transactions", hostWorkspace)).isEqualTo(hostRows);
		assertThat(rowsOf("transactions", own)).isZero();
		host.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
	}

	@Test
	void aWorkspaceOfOnlyThePersonIsErasedEvenWhenItIsNotThePersonalOne() throws Exception {
		ApiTestSupport leaving = person();
		String extra = UUID.randomUUID().toString();
		execute("INSERT INTO workspaces (id, name) VALUES ('" + extra + "', 'Empresa')");
		execute("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('" + extra + "', '" + leaving.userId() + "', 'OWNER')");
		execute("INSERT INTO tags (workspace_id, name) VALUES ('" + extra + "', 'imposto')");
		requestDeletion(leaving);
		String ref = refOf(leaving);

		runUntilDone();

		assertThat(count("SELECT count(*) FROM workspaces WHERE id = '" + extra + "'")).isZero();
		assertThat(count("SELECT count(*) FROM tags WHERE workspace_id = '" + extra + "'")).isZero();
		assertThat(one("SELECT workspaces_erased FROM account_deletion_audit WHERE id = '" + ref + "'")).isEqualTo("2");
	}

	@Test
	void finishingAnAccountThatIsAlreadyGoneIsNotAnError() throws Exception {
		ApiTestSupport api = person();
		UUID id = UUID.fromString(api.userId());
		requestDeletion(api);
		runUntilDone();

		assertThat(accountRepository.finishDeletion(id, clockNow())).isEmpty();
	}

	@Test
	void anAccountIsNotFinishedBeforeItsLoginIsGone() throws Exception {
		ApiTestSupport api = person();
		String userId = api.userId();
		requestDeletion(api);

		org.assertj.core.api.Assertions.assertThatThrownBy(() -> accountRepository.finishDeletion(UUID.fromString(userId), clockNow()))
			.hasMessageContaining("not ready to finish");
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + userId + "'")).isEqualTo(1);
	}

}
