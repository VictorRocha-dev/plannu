package com.yelvo.plannu.identity.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.identity.internal.account.AccountTestBase;
import com.yelvo.plannu.identity.internal.account.FakeAccountMailer.Sent;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/**
 * The account e-mails end to end: published with the change, sent after the commit, once, retried, and never in the way of the request.
 */
class AccountMailTests extends AccountTestBase {

	private static final Duration TIME = Duration.ofSeconds(15);

	@Autowired
	private AccountMailRetryJob retry;
	@Autowired
	private AccountMailListener listener;

	private String emailOf(ApiTestSupport api) throws Exception {
		return api.read(api.call(HttpMethod.GET, "/me"), "/email");
	}

	private List<Sent> mailsOf(ApiTestSupport api) throws Exception {
		return mailer.to(emailOf(api));
	}

	private void accept(ApiTestSupport api) throws Exception {
		api.call(HttpMethod.POST, "/me/terms", Map.of("version", api.read(api.call(HttpMethod.GET, "/me"), "/terms/currentVersion")))
			.andExpect(status().isOk());
	}

	private Sent only(ApiTestSupport api) throws Exception {
		await().atMost(TIME).untilAsserted(() -> assertThat(mailsOf(api)).hasSize(1));
		return mailsOf(api).getFirst();
	}

	@Test
	void acceptingTheTermsSendsNoEmail() throws Exception {
		ApiTestSupport api = person();

		accept(api);

		Thread.sleep(300);
		assertThat(mailsOf(api)).isEmpty();
	}

	@Test
	void scheduledAndRestoredEachGoOnceWithTheDayInBrasiliaTime() throws Exception {
		clockAt("2026-12-14T15:00:00Z");
		ApiTestSupport api = person();

		requestDeletion(api);

		Sent scheduled = only(api);
		assertThat(scheduled.mail().subject()).isEqualTo("Sua conta do Plannu será excluída em 21 de dezembro de 2026");
		assertThat(scheduled.mail().html()).contains("Voltar atrás").contains("baixa uma cópia");

		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk());
		api.call(HttpMethod.POST, "/me/restore").andExpect(status().isOk());

		await().atMost(TIME).untilAsserted(() -> assertThat(mailsOf(api)).hasSize(2));
		Thread.sleep(300);
		assertThat(mailsOf(api)).hasSize(2);
		assertThat(mailsOf(api).get(1).mail().subject()).isEqualTo("Sua conta do Plannu voltou ao normal");
	}

	@Test
	void aRefusedRequestSendsNothing() throws Exception {
		ApiTestSupport api = subscriber();
		asaas.failure = new com.yelvo.plannu.billing.internal.providers.AsaasException(
			com.yelvo.plannu.billing.internal.providers.AsaasException.Kind.NETWORK, "down", 0, List.of(), null);

		api.call(HttpMethod.DELETE, "/me").andExpect(status().isServiceUnavailable());

		Thread.sleep(300);
		assertThat(mailsOf(api)).isEmpty();
	}

	@Test
	void theDeletedMailGoesToTheAddressAfterTheAccountIsGone() throws Exception {
		ApiTestSupport api = person();
		String email = emailOf(api);
		String id = api.userId();
		requestDeletion(api);
		await().atMost(TIME).untilAsserted(() -> assertThat(mailer.to(email)).hasSize(1));

		runUntilDone();

		assertThat(count("SELECT count(*) FROM users WHERE id = '" + id + "'")).isZero();
		await().atMost(TIME).untilAsserted(() -> assertThat(mailer.to(email)).hasSize(2));
		Sent deleted = mailer.to(email).get(1);
		assertThat(deleted.mail().subject()).isEqualTo("Sua conta do Plannu foi excluída");
		assertThat(deleted.mail().html()).doesNotContain("R$");
	}

	@Test
	void anAccountDeletedTwiceByTwoRunsGetsOneDeletedMail() throws Exception {
		ApiTestSupport api = person();
		String email = emailOf(api);
		requestDeletion(api);
		runUntilDone();
		purge.runOnce();
		purge.runOnce();

		await().atMost(TIME).untilAsserted(() -> assertThat(mailer.to(email)).hasSize(2));
		Thread.sleep(300);
		assertThat(mailer.to(email)).hasSize(2);
	}

	@Test
	void aMailServerThatRefusesDoesNotBreakTheRequestAndTheRetrySendsItOnce() throws Exception {
		mailer.refuse = 1;
		ApiTestSupport api = person();

		requestDeletion(api);

		String email = emailOf(api);
		await().atMost(TIME).until(() -> mailer.refuse == 0);
		assertThat(mailer.to(email)).isEmpty();
		assertThat(api.read(api.call(HttpMethod.GET, "/me"), "/account/state")).isEqualTo("DELETION_SCHEDULED");

		advance(Duration.ofMinutes(6));
		await().atMost(TIME).untilAsserted(() -> {
			retry.runOnce();
			assertThat(mailer.to(email)).hasSize(1);
		});
		Thread.sleep(300);
		retry.runOnce();
		Thread.sleep(300);
		assertThat(mailer.to(email)).hasSize(1);
	}

	@Test
	void theSameEventHandledTwiceSendsOnce() throws Exception {
		AccountMail mail = AccountMail.restored("twice-" + UUID.randomUUID() + "@example.com", "Ana Souza");

		listener.on(mail);
		listener.on(mail);

		await().atMost(TIME).untilAsserted(() -> assertThat(mailer.to(mail.email())).hasSize(1));
		Thread.sleep(300);
		assertThat(mailer.to(mail.email())).hasSize(1);
	}

	@Test
	void withoutAMailServerNothingIsSentAndNothingFails() throws Exception {
		mailer.enabled = false;
		ApiTestSupport api = person();

		accept(api);
		requestDeletion(api);

		Thread.sleep(500);
		assertThat(mailer.sent).isEmpty();
		assertThat(api.read(api.call(HttpMethod.GET, "/me"), "/account/state")).isEqualTo("DELETION_SCHEDULED");
	}

	@Test
	void anEmailThatNeverWentIsDroppedAfterTheLimitSoTheAddressDoesNotStay() throws Exception {
		AccountMail mail = AccountMail.restored("stale-" + UUID.randomUUID() + "@example.com", "Ana");
		String eventType = AccountMail.class.getName();
		execute("INSERT INTO event_publication (id, listener_id, event_type, serialized_event, publication_date) VALUES ('" + UUID.randomUUID()
			+ "', 'x', '" + eventType + "', '{\"email\":\"" + mail.email() + "\"}', '"
			+ clockNow().minus(Duration.ofDays(4)) + "')");

		retry.runOnce();

		assertThat(count("SELECT count(*) FROM event_publication WHERE serialized_event LIKE '%" + mail.email() + "%'")).isZero();
	}

	@Test
	void aFinishedEmailLeavesNothingInTheRegistry() throws Exception {
		ApiTestSupport api = person();
		String email = emailOf(api);
		requestDeletion(api);
		await().atMost(TIME).untilAsserted(() -> assertThat(mailer.to(email)).hasSize(1));

		await().atMost(TIME).untilAsserted(
			() -> assertThat(count("SELECT count(*) FROM event_publication WHERE serialized_event LIKE '%" + email + "%'")).isZero());
	}

}
