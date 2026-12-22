package com.yelvo.plannu.identity.internal.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.billing.internal.providers.AsaasException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

/**
 * GET, PATCH /me, POST /me/terms, DELETE /me and POST /me/restore: what the person sees and what the server keeps.
 */
class UserAccountEndpointTests extends AccountTestBase {

	private JsonNode me(ApiTestSupport api) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/me").andReturn().getResponse().getContentAsString());
	}

	// ---- GET /me ----

	@Test
	void aNewAccountIsActiveAndHasToAcceptTheTerms() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/me").andExpect(status().isOk())
			.andExpect(jsonPath("$.account.state").value("ACTIVE"))
			.andExpect(jsonPath("$.account.deletionScheduledFor").doesNotExist())
			.andExpect(jsonPath("$.terms.acceptedVersion").doesNotExist())
			.andExpect(jsonPath("$.terms.acceptedAt").doesNotExist())
			.andExpect(jsonPath("$.terms.currentVersion").value(termsInForce()))
			.andExpect(jsonPath("$.terms.acceptanceRequired").value(true))
			.andExpect(jsonPath("$.workspace.role").value("OWNER"));
	}

	// ---- PATCH /me ----

	@Test
	void renamesThePersonEvenWhenTheSubscriptionIsReadOnly() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.PATCH, "/me", Map.of("name", "  Maria   da  Silva ")).andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Maria da Silva"));

		assertThat(me(api).path("name").asText()).isEqualTo("Maria da Silva");
		// The writes of the account are open to a read only subscription: a new account has none yet.
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Nova")).andExpect(status().isPaymentRequired());
	}

	@Test
	void refusesAnEmptyOrTooLongName() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.PATCH, "/me", Map.of("name", "   ")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("name"));
		api.call(HttpMethod.PATCH, "/me", Map.of("name", "x".repeat(81))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].message").value("Use até 80 caracteres."));
		api.call(HttpMethod.PATCH, "/me", "{}").andExpect(status().isBadRequest());
		// Spaces collapse before the limit is checked, so this is 80 characters and fits.
		api.call(HttpMethod.PATCH, "/me", Map.of("name", "y".repeat(80))).andExpect(status().isOk());
	}

	@Test
	void aNameWithOnlyInvisibleSpacesIsEmpty() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.PATCH, "/me", Map.of("name", "\u2003\n\t")).andExpect(status().isBadRequest());
	}

	// ---- POST /me/terms ----

	@Test
	void recordsTheVersionAndTheTimeAndKeepsTheFirstTimeWhenAcceptedAgain() throws Exception {
		ApiTestSupport api = user();
		today("2026-12-22");

		api.call(HttpMethod.POST, "/me/terms", Map.of("version", termsInForce())).andExpect(status().isOk())
			.andExpect(jsonPath("$.terms.acceptedVersion").value(termsInForce()))
			.andExpect(jsonPath("$.terms.acceptanceRequired").value(false));
		Instant first = Instant.parse(me(api).at("/terms/acceptedAt").asText());
		advance(java.time.Duration.ofHours(3));
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", termsInForce())).andExpect(status().isOk());

		assertThat(Instant.parse(me(api).at("/terms/acceptedAt").asText())).isEqualTo(first);
		assertThat(first).isEqualTo(Instant.parse("2026-12-22T15:00:00Z"));
	}

	@Test
	void onlyTheVersionInForceCanBeAccepted() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/me/terms", Map.of("version", "2020-01-01")).andExpect(status().isConflict());
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", "9999-01-01")).andExpect(status().isConflict());
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", " ")).andExpect(status().isBadRequest());
		assertThat(me(api).at("/terms/acceptedVersion").isNull()).isTrue();
	}

	@Test
	void acceptingIsNeededAgainWhenTheVersionInForceIsNewer() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", termsInForce())).andExpect(status().isOk());
		String id = api.userId();

		// An older acceptance (the terms moved on) asks again; a newer one (the terms were rolled back) does not.
		execute("UPDATE users SET terms_version = '2026-06-01' WHERE id = '" + id + "'");
		assertThat(me(api).at("/terms/acceptanceRequired").asBoolean()).isTrue();
		assertThat(me(api).at("/terms/acceptedVersion").asText()).isEqualTo("2026-06-01");
		execute("UPDATE users SET terms_version = '2027-03-01' WHERE id = '" + id + "'");
		assertThat(me(api).at("/terms/acceptanceRequired").asBoolean()).isFalse();
		execute("UPDATE users SET terms_version = '2026-06-01' WHERE id = '" + id + "'");
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", termsInForce())).andExpect(status().isOk())
			.andExpect(jsonPath("$.terms.acceptanceRequired").value(false));
	}

	// ---- DELETE /me ----

	@Test
	void schedulesTheDeletionSevenDaysAheadAndClosesTheAccount() throws Exception {
		ApiTestSupport api = person();
		today("2026-12-14");

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isOk())
			.andExpect(jsonPath("$.account.state").value("DELETION_SCHEDULED"))
			.andExpect(jsonPath("$.account.deletionRequestedAt").value("2026-12-14T15:00:00Z"))
			.andExpect(jsonPath("$.account.deletionScheduledFor").value("2026-12-21T15:00:00Z"));

		api.call(HttpMethod.GET, "/accounts").andExpect(status().isForbidden())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
			.andExpect(jsonPath("$.code").value("account_deletion_scheduled"))
			.andExpect(jsonPath("$.deletionDate").value("2026-12-21T15:00:00Z"))
			.andExpect(jsonPath("$.status").value(403))
			.andExpect(jsonPath("$.detail").value("Sua conta será excluída em 21/12/2026. Restaure a conta para voltar a usar o Plannu."));
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Nova")).andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("account_deletion_scheduled"));
	}

	@Test
	void theWaitIsInTheBrasiliaDayOfTheMessage() throws Exception {
		ApiTestSupport api = person();
		// 23:00 of the 13th in Brasília is 02:00 UTC of the 14th: the day in the message is Brasília's, the field is the instant.
		clockAt("2026-12-14T02:00:00Z");

		requestDeletion(api);

		api.call(HttpMethod.GET, "/budget").andExpect(status().isForbidden())
			.andExpect(jsonPath("$.deletionDate").value("2026-12-21T02:00:00Z"))
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("20/12/2026")));
	}

	@Test
	void askingTwiceNeverMovesTheDate() throws Exception {
		ApiTestSupport api = person();
		today("2026-12-14");
		requestDeletion(api);
		advance(java.time.Duration.ofDays(3));

		// The second request is a request like any other: refused, and it says the date that was set.
		api.call(HttpMethod.DELETE, "/me").andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("account_deletion_scheduled"))
			.andExpect(jsonPath("$.deletionDate").value("2026-12-21T15:00:00Z"));
		assertThat(me(api).at("/account/deletionScheduledFor").asText()).isEqualTo("2026-12-21T15:00:00Z");
		assertThat(count("SELECT count(*) FROM users WHERE id = '" + api.userId() + "' AND deletion_requested_at = '2026-12-14T15:00:00Z'")).isEqualTo(1);
	}

	@Test
	void theRepositoryKeepsTheFirstDateEvenIfTwoRequestsRace() throws Exception {
		ApiTestSupport api = person();
		today("2026-12-14");
		requestDeletion(api);

		Instant again = accountRepository.scheduleDeletion(java.util.UUID.fromString(api.userId()), clockNow(), clockNow().plusSeconds(99));

		assertThat(again).isEqualTo(Instant.parse("2026-12-21T15:00:00Z"));
	}

	@Test
	void cancelsTheSubscriptionAtOnceAndKeepsThePaidPeriod() throws Exception {
		ApiTestSupport api = subscriber();
		String subscription = one("SELECT asaas_subscription_id FROM subscriptions WHERE user_id = '" + api.userId() + "'");

		requestDeletion(api);

		assertThat(cancellations()).containsExactly("cancelSubscription:" + subscription);
		assertThat(one("SELECT status || ' ' || coalesce(asaas_subscription_id, 'none') || ' ' || current_period_end FROM subscriptions WHERE user_id = '" + api.userId() + "'"))
			.isEqualTo("CANCELED none " + today().plusDays(30));
	}

	@Test
	void aPersonWhoNeverSubscribedCanDelete() throws Exception {
		ApiTestSupport api = user();

		requestDeletion(api);

		assertThat(cancellations()).isEmpty();
		assertThat(me(api).at("/account/state").asText()).isEqualTo("DELETION_SCHEDULED");
	}

	@Test
	void aCourtesyAccountHasNothingToCancel() throws Exception {
		ApiTestSupport api = person();

		requestDeletion(api);

		assertThat(cancellations()).isEmpty();
		assertThat(one("SELECT status FROM subscriptions WHERE user_id = '" + api.userId() + "'")).isEqualTo("COMP");
	}

	@Test
	void aSubscriptionAsaasAlreadyRemovedDoesNotStopTheDeletion() throws Exception {
		ApiTestSupport api = subscriber();
		asaas.cancelNotFound = true;

		requestDeletion(api);

		assertThat(one("SELECT status FROM subscriptions WHERE user_id = '" + api.userId() + "'")).isEqualTo("CANCELED");
	}

	@Test
	void whenAsaasIsDownNothingIsScheduledAndThePersonIsToldToTryAgain() throws Exception {
		ApiTestSupport api = subscriber();
		asaas.failure = new AsaasException(AsaasException.Kind.NETWORK, "down", 0, List.of(), null);

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isServiceUnavailable())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));

		assertThat(me(api).at("/account/state").asText()).isEqualTo("ACTIVE");
		assertThat(one("SELECT status FROM subscriptions WHERE user_id = '" + api.userId() + "'")).isEqualTo("ACTIVE");
		// And it works once Asaas is back.
		asaas.failure = null;
		requestDeletion(api);
	}

	@Test
	void anythingElseThatGoesWrongWhileStoppingTheSubscriptionIsAlsoUnavailableAndNothingIsScheduled() throws Exception {
		ApiTestSupport api = subscriber();
		asaas.failure = new AsaasException(AsaasException.Kind.CONFIG, "no key", 0, List.of(), null);

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isServiceUnavailable());

		assertThat(me(api).at("/account/state").asText()).isEqualTo("ACTIVE");
	}

	@Test
	void aServerThatCannotRemoveTheLoginRefusesInsteadOfHalfDeleting() throws Exception {
		ApiTestSupport api = subscriber();
		keycloak.configured = false;

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isServiceUnavailable())
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));

		// Not even the subscription was touched.
		assertThat(cancellations()).isEmpty();
		assertThat(me(api).at("/account/state").asText()).isEqualTo("ACTIVE");
	}

	@Test
	void theProtectedAccountsCannotBeDeletedWhateverTheCase() throws Exception {
		ApiTestSupport demo = new ApiTestSupport(mvc, json, "protected-demo@example.com");
		ApiTestSupport owner = new ApiTestSupport(mvc, json, "OTHER@example.com");

		for (ApiTestSupport api : List.of(demo, owner)) {
			api.call(HttpMethod.DELETE, "/me").andExpect(status().isForbidden())
				.andExpect(jsonPath("$.code").value("account_protected"))
				.andExpect(jsonPath("$.detail").value("Esta conta não pode ser alterada nem excluída."));
			assertThat(me(api).at("/account/state").asText()).isEqualTo("ACTIVE");
			api.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
		}
	}

	/** The live demo's token: a service account, so no e-mail and no name, only the client it was issued to. */
	/** What was asked of Asaas to stop charging (the lookups it makes to find the subscription do not count). */
	private List<String> cancellations() {
		return asaas.calls.stream().filter(call -> call.startsWith("cancel")).toList();
	}

	@org.springframework.beans.factory.annotation.Value("${plannu.account.terms.version}")
	private String termsVersion;

	private String termsInForce() {
		return termsVersion;
	}

	private static org.springframework.test.web.servlet.request.RequestPostProcessor clientToken(String client) {
		return org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt()
			.jwt(j -> j.subject("sa-" + client).claim("azp", client).claim("preferred_username", "service-account-" + client + "-x"));
	}

	@Test
	void aProtectedClientCannotRenameOrDeleteWhateverItsE_mailOrItsCase() throws Exception {
		for (String client : List.of("Plannu-Demo", "PLANNU-DEMO")) {
			mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/me").with(clientToken(client)))
				.andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("account_protected"));
			mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/me").with(clientToken(client))
				.contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Outro nome\"}"))
				.andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("account_protected"));
		}
		// The demo is off in these tests, so the token of its real client opens nothing at all (DemoReadOnlyTests has it on).
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/me").with(clientToken("plannu-demo")))
			.andExpect(status().isUnauthorized());
		// A token of another client with the same shape is an ordinary account.
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/me").with(clientToken("plannu-mobile"))
			.contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Maria\"}")).andExpect(status().isOk());
	}

	// ---- what a scheduled account may still do ----

	@Test
	void aScheduledAccountStillReadsItselfAndExports() throws Exception {
		ApiTestSupport api = person();
		String workspace = seed(api);
		long transactions = rowsOf("transactions", workspace);
		requestDeletion(api);

		api.call(HttpMethod.GET, "/me").andExpect(status().isOk())
			.andExpect(jsonPath("$.account.state").value("DELETION_SCHEDULED"));
		var zip = api.call(HttpMethod.GET, "/export/data").andExpect(status().isOk()).andReturn().getResponse();
		assertThat(zip.getContentType()).isEqualTo("application/zip");
		assertThat(zip.getContentAsByteArray().length).isGreaterThan(500);
		api.call(HttpMethod.GET, "/export/transactions").andExpect(status().isOk());
		// Nothing was lost by asking.
		assertThat(rowsOf("transactions", workspace)).isEqualTo(transactions).isGreaterThanOrEqualTo(2);
	}

	@Test
	void theExportDuringTheWaitHasTheAttachmentsToo() throws Exception {
		ApiTestSupport api = person();
		seed(api);
		requestDeletion(api);

		byte[] archive = api.call(HttpMethod.GET, "/export/data").andReturn().getResponse().getContentAsByteArray();

		List<String> names = new java.util.ArrayList<>();
		try (java.util.zip.ZipInputStream zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(archive))) {
			for (java.util.zip.ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				names.add(entry.getName());
			}
		}
		assertThat(names).anyMatch(n -> n.startsWith("anexos/") && n.endsWith("receipt.png"));
		assertThat(names).contains("dados/transactions.json");
	}

	@Test
	void theGateComesBeforeTheSubscriptionGuard() throws Exception {
		// A read only account that scheduled its deletion is told about the deletion, not to subscribe.
		ApiTestSupport api = user();
		requestDeletion(api);

		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Nova")).andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("account_deletion_scheduled"));
	}

	@Test
	void anotherPersonIsNotAffected() throws Exception {
		ApiTestSupport leaving = person();
		ApiTestSupport staying = person();
		requestDeletion(leaving);

		staying.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
		staying.call(HttpMethod.POST, "/accounts", Map.of("name", "Nova")).andExpect(status().isCreated());
	}

	// ---- POST /me/restore ----

	@Test
	void restoringBringsEverythingBackAsItWas() throws Exception {
		ApiTestSupport api = person();
		String workspace = seed(api);
		long transactions = rowsOf("transactions", workspace);
		requestDeletion(api);

		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk())
			.andExpect(jsonPath("$.account.state").value("ACTIVE"))
			.andExpect(jsonPath("$.account.deletionScheduledFor").doesNotExist());

		assertThat(rowsOf("transactions", workspace)).isEqualTo(transactions);
		api.call(HttpMethod.GET, "/accounts").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "After")).andExpect(status().isCreated());
		assertThat(one("SELECT concat_ws(',', deletion_ref, deletion_requested_at, deletion_scheduled_for, purge_retry_at, purge_last_error) FROM users WHERE id = '" + api.userId() + "'"))
			.isEmpty();
		// And the person can ask again later: a fresh seven days.
		advance(java.time.Duration.ofDays(1));
		requestDeletion(api);
		assertThat(me(api).at("/account/deletionScheduledFor").asText()).isEqualTo("2026-12-22T15:00:00Z");
	}

	@Test
	void aPaidPeriodStillRunningStaysValidAfterRestoring() throws Exception {
		ApiTestSupport api = subscriber();
		requestDeletion(api);

		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk());

		// The renewal was canceled (Asaas cannot bring it back) but what was paid is used until its last day.
		api.call(HttpMethod.GET, "/billing").andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("CANCELED"))
			.andExpect(jsonPath("$.access").value("FULL"))
			.andExpect(jsonPath("$.periodEndsOn").value(today().plusDays(30).toString()));
		api.call(HttpMethod.POST, "/accounts", Map.of("name", "Still paid")).andExpect(status().isCreated());
	}

	@Test
	void restoringAnActiveAccountChangesNothing() throws Exception {
		ApiTestSupport api = person();

		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk())
			.andExpect(jsonPath("$.account.state").value("ACTIVE"));
	}

	@Test
	void restoringIsRefusedOnceTheServerBeganDeleting() throws Exception {
		ApiTestSupport api = person();
		requestDeletion(api);
		dueDate();
		purge.runOnce();

		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("account_deleting"));
		api.call(HttpMethod.GET, "/me").andExpect(status().isOk()).andExpect(jsonPath("$.account.state").value("DELETING"));
	}

}
