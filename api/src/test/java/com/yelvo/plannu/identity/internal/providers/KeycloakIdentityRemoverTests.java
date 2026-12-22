package com.yelvo.plannu.identity.internal.providers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.ExpectedCount.once;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.io.IOException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * The Keycloak adapter, answered by {@link MockRestServiceServer}: nothing here reaches the network.
 */
class KeycloakIdentityRemoverTests {

	private static final String BASE = "https://id.example.test";
	private static final String TOKEN_URL = BASE + "/realms/plannu/protocol/openid-connect/token";
	private static final String SECRET = "s3cret-value";
	private static final String TOKEN = "{\"access_token\":\"admin-token\",\"expires_in\":60}";

	/** A clock the test moves. */
	private static final class Moving extends Clock {

		Instant now = Instant.parse("2026-12-22T10:00:00Z");

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}

	}

	private final String subject = UUID.randomUUID().toString();
	private final Moving clock = new Moving();
	private MockRestServiceServer server;
	private KeycloakIdentityRemover remover;

	@BeforeEach
	void arrange() {
		RestClient.Builder builder = KeycloakIdentityRemover.builder(BASE);
		server = MockRestServiceServer.bindTo(builder).build();
		remover = new KeycloakIdentityRemover(JsonMapper.builder().build(), clock, builder.build(), "plannu", "plannu-account-admin", SECRET);
	}

	private void token() {
		server.expect(requestTo(TOKEN_URL)).andExpect(method(HttpMethod.POST))
			.andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_FORM_URLENCODED))
			.andExpect(content().string("grant_type=client_credentials&client_id=plannu-account-admin&client_secret=" + SECRET))
			.andRespond(withSuccess(TOKEN, MediaType.APPLICATION_JSON));
	}

	private void logoutAndDelete() {
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andExpect(method(HttpMethod.POST))
			.andExpect(header("Authorization", "Bearer admin-token")).andRespond(withNoContent());
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject)).andExpect(method(HttpMethod.DELETE))
			.andExpect(header("Authorization", "Bearer admin-token")).andRespond(withNoContent());
	}

	@Test
	void splitsTheIssuerIntoKeycloakAndRealm() {
		assertThat(KeycloakIdentityRemover.splitIssuer("https://id.example.test/realms/plannu")).containsExactly("https://id.example.test", "plannu");
		assertThat(KeycloakIdentityRemover.splitIssuer("http://localhost:8180/auth/realms/my-realm/")).containsExactly("http://localhost:8180/auth", "my-realm");
		assertThatThrownBy(() -> KeycloakIdentityRemover.splitIssuer("https://id.example.test/plannu")).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void endsTheSessionsAndDeletesTheUserWithTheServiceAccountToken() {
		token();
		logoutAndDelete();

		remover.remove(subject);

		server.verify();
	}

	@Test
	void keepsTheTokenUntilItIsAboutToExpire() {
		String other = UUID.randomUUID().toString();
		token();
		logoutAndDelete();
		// Within the lifetime (60 s minus the 30 s margin) the same token is used: no second request to the token endpoint.
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + other + "/logout")).andExpect(header("Authorization", "Bearer admin-token"))
			.andRespond(withNoContent());
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + other)).andRespond(withNoContent());

		remover.remove(subject);
		clock.now = clock.now.plusSeconds(10);
		remover.remove(other);

		server.verify();
	}

	@Test
	void asksForANewTokenOnceItIsAboutToExpire() {
		token();
		logoutAndDelete();
		server.expect(requestTo(TOKEN_URL)).andRespond(withSuccess("{\"access_token\":\"second-token\",\"expires_in\":60}", MediaType.APPLICATION_JSON));
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andExpect(header("Authorization", "Bearer second-token"))
			.andRespond(withNoContent());
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject)).andExpect(header("Authorization", "Bearer second-token"))
			.andRespond(withNoContent());

		remover.remove(subject);
		clock.now = clock.now.plusSeconds(31);
		remover.remove(subject);

		server.verify();
	}

	@Test
	void aUserThatIsAlreadyGoneIsFine() {
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withStatus(HttpStatus.NOT_FOUND));
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject)).andRespond(withStatus(HttpStatus.NOT_FOUND));

		remover.remove(subject);

		server.verify();
	}

	@Test
	void aSubjectThatIsNotAKeycloakIdIsNotSentAnywhere() {
		remover.remove("not-a-uuid");
		remover.remove("../../master");

		server.verify();
	}

	@Test
	void aRefusedTokenIsRenewedOnceAndThenGivenUp() {
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class)
			.hasMessage("Keycloak refused the admin token");
		server.verify();
	}

	@Test
	void aRenewedTokenLetsTheCallThrough() {
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withStatus(HttpStatus.UNAUTHORIZED));
		token();
		logoutAndDelete();

		remover.remove(subject);

		server.verify();
	}

	@Test
	void keycloakRefusingTheClientIsReportedWithoutItsAnswer() {
		server.expect(requestTo(TOKEN_URL)).andRespond(withStatus(HttpStatus.UNAUTHORIZED).body("{\"error\":\"unauthorized_client\",\"detail\":\"ana@example.com\"}")
			.contentType(MediaType.APPLICATION_JSON));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class)
			.hasMessage("Keycloak refused the admin client (401)").message().doesNotContain("ana@example.com", SECRET);
	}

	@Test
	void anAnswerWithoutATokenIsAFailure() {
		server.expect(requestTo(TOKEN_URL)).andRespond(withSuccess("{\"token_type\":\"Bearer\"}", MediaType.APPLICATION_JSON));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak gave no admin token");
	}

	@Test
	void aTokenAnswerThatIsNotJsonIsAFailure() {
		server.expect(requestTo(TOKEN_URL)).andRespond(withSuccess("<html>", MediaType.TEXT_HTML));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak did not give an admin token");
	}

	@Test
	void aTokenEndpointThatIsDownIsAFailure() {
		server.expect(requestTo(TOKEN_URL)).andRespond(withStatus(HttpStatus.BAD_GATEWAY));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak did not give an admin token");
	}

	@Test
	void aServerErrorOnDeleteIsReportedAsNotAnswering() {
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withNoContent());
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak did not answer");
	}

	@Test
	void aClientErrorOnDeleteSaysWhichStatus() {
		token();
		server.expect(requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withStatus(HttpStatus.FORBIDDEN));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak answered 403");
	}

	@Test
	void aNetworkFailureIsReportedAsNotAnswering() {
		token();
		server.expect(once(), requestTo(BASE + "/admin/realms/plannu/users/" + subject + "/logout")).andRespond(withException(new IOException("reset")));

		assertThatThrownBy(() -> remover.remove(subject)).isInstanceOf(IdentityProviderException.class).hasMessage("Keycloak did not answer");
	}

	@Test
	void withoutASecretNothingIsCalled() {
		KeycloakIdentityRemover none = new KeycloakIdentityRemover(JsonMapper.builder().build(), clock, "https://example.invalid", "plannu", "plannu-account-admin", "  ", java.time.Duration.ofSeconds(1));
		KeycloakIdentityRemover missing = new KeycloakIdentityRemover(JsonMapper.builder().build(), clock, "https://example.invalid", "plannu", "plannu-account-admin", null, java.time.Duration.ofSeconds(1));

		assertThat(none.configured()).isFalse();
		assertThat(missing.configured()).isFalse();
		assertThatThrownBy(() -> none.remove(subject)).isInstanceOf(IdentityProviderException.class);
		assertThat(remover.configured()).isTrue();
	}

}
