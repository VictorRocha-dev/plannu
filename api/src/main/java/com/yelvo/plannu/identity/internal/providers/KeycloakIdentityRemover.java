package com.yelvo.plannu.identity.internal.providers;

import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Keycloak Admin REST API (https://www.keycloak.org/docs-api/latest/rest-api/), called as a service account of a confidential
 * client (client credentials grant) whose only role is {@code manage-users} of the realm-management client: it can delete a
 * user and nothing else (no clients, realm settings or roles). The token is kept until shortly before it expires.
 * Every call has a timeout and fails with {@link IdentityProviderException}; nothing is retried here, the job that calls this
 * retries later with a growing wait. Nothing Keycloak answers is copied into an exception or a log (it can name the person).
 */
public class KeycloakIdentityRemover implements IdentityRemover {

	private static final Duration TOKEN_MARGIN = Duration.ofSeconds(30);

	private record Token(String value, Instant expiresAt) {
	}

	private final RestClient http;
	private final ObjectMapper json;
	private final Clock clock;
	private final String realm;
	private final String clientId;
	private final String clientSecret;
	private volatile Token token;

	public KeycloakIdentityRemover(ObjectMapper json, Clock clock, String baseUrl, String realm, String clientId,
			String clientSecret, Duration timeout) {
		this(json, clock, client(baseUrl, timeout), realm, clientId, clientSecret);
	}

	/** The client is given so a test can answer in place of Keycloak. */
	KeycloakIdentityRemover(ObjectMapper json, Clock clock, RestClient http, String realm, String clientId, String clientSecret) {
		this.json = json;
		this.clock = clock;
		this.http = http;
		this.realm = realm;
		this.clientId = clientId;
		this.clientSecret = clientSecret == null ? "" : clientSecret.trim();
	}

	static RestClient.Builder builder(String baseUrl) {
		return RestClient.builder().baseUrl(baseUrl);
	}

	private static RestClient client(String baseUrl, Duration timeout) {
		HttpClient client = HttpClient.newBuilder().connectTimeout(timeout).build();
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
		factory.setReadTimeout(timeout);
		return builder(baseUrl).requestFactory(factory).build();
	}

	/** The Keycloak address and the realm out of the issuer of the tokens (https://host/realms/plannu). */
	public static String[] splitIssuer(String issuer) {
		String trimmed = issuer.endsWith("/") ? issuer.substring(0, issuer.length() - 1) : issuer;
		int at = trimmed.lastIndexOf("/realms/");
		if (at < 0) {
			throw new IllegalArgumentException("The issuer must look like https://host/realms/name: " + issuer);
		}
		return new String[] { trimmed.substring(0, at), trimmed.substring(at + "/realms/".length()) };
	}

	@Override
	public boolean configured() {
		return !clientSecret.isEmpty();
	}

	@Override
	public void remove(String subject) {
		if (!configured()) {
			throw new IdentityProviderException("Keycloak admin credentials are not configured");
		}
		UUID id;
		try {
			id = UUID.fromString(subject);
		}
		catch (IllegalArgumentException e) {
			// Not a Keycloak user id (they are all UUIDs): there is no such user to remove.
			return;
		}
		// Ends the sessions and revokes the refresh tokens first; deleting the user would drop them too, but a stuck session
		// store must not be able to leave a deleted person signed in.
		send(() -> http.post().uri("/admin/realms/{realm}/users/{id}/logout", realm, id));
		send(() -> http.delete().uri("/admin/realms/{realm}/users/{id}", realm, id));
	}

	/** Sends one request with the token; a 404 means the user is already gone. A rejected token is renewed once. */
	private void send(java.util.function.Supplier<RestClient.RequestHeadersSpec<?>> request) {
		for (int attempt = 0; attempt < 2; attempt++) {
			try {
				request.get().header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken()).retrieve().toBodilessEntity();
				return;
			}
			catch (HttpClientErrorException.NotFound e) {
				return;
			}
			catch (HttpClientErrorException.Unauthorized e) {
				token = null;
				if (attempt == 1) {
					throw new IdentityProviderException("Keycloak refused the admin token");
				}
			}
			catch (HttpClientErrorException e) {
				throw new IdentityProviderException("Keycloak answered " + e.getStatusCode().value());
			}
			catch (RestClientException e) {
				throw new IdentityProviderException("Keycloak did not answer");
			}
		}
	}

	private String accessToken() {
		Token current = token;
		if (current != null && clock.instant().isBefore(current.expiresAt().minus(TOKEN_MARGIN))) {
			return current.value();
		}
		MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
		form.add("grant_type", "client_credentials");
		form.add("client_id", clientId);
		form.add("client_secret", clientSecret);
		try {
			String body = http.post().uri("/realms/{realm}/protocol/openid-connect/token", realm)
				.contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().body(String.class);
			JsonNode answer = json.readTree(body);
			String value = answer.path("access_token").asText("");
			if (value.isEmpty()) {
				throw new IdentityProviderException("Keycloak gave no admin token");
			}
			Token fresh = new Token(value, clock.instant().plusSeconds(answer.path("expires_in").asLong(60)));
			token = fresh;
			return value;
		}
		catch (HttpClientErrorException e) {
			throw new IdentityProviderException("Keycloak refused the admin client (" + e.getStatusCode().value() + ")");
		}
		catch (RestClientException | tools.jackson.core.JacksonException e) {
			throw new IdentityProviderException("Keycloak did not give an admin token");
		}
	}

}
