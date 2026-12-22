package com.yelvo.plannu.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/**
 * Who may open /mcp: the same decoder as REST (issuer, signature, audience) plus the connector scope, and the answers the
 * MCP authorization spec asks for.
 */
class McpAccessTests extends McpTestBase {

	private static final String INIT = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-06-18\","
		+ "\"capabilities\":{},\"clientInfo\":{\"name\":\"test\",\"version\":\"1\"}}}";

	private HttpResponse<String> post(String authorization) throws Exception {
		HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(baseUrl() + "/mcp"))
			.header("Content-Type", "application/json").header("Accept", "application/json, text/event-stream")
			.POST(HttpRequest.BodyPublishers.ofString(INIT));
		if (authorization != null) {
			request.header("Authorization", authorization);
		}
		return HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
	}

	private static String subject() {
		return "user-" + UUID.randomUUID();
	}

	@Test
	void noTokenAnswers401WithTheMetadataAndTheScope() throws Exception {
		HttpResponse<String> response = post(null);

		assertThat(response.statusCode()).isEqualTo(401);
		assertThat(response.headers().firstValue("WWW-Authenticate").orElseThrow())
			.isEqualTo("Bearer resource_metadata=\"" + baseUrl() + "/.well-known/oauth-protected-resource/mcp\", scope=\"openid profile email mcp:tools\"");
	}

	@Test
	void aTokenForAnotherAudienceIsRefusedWithInvalidToken() throws Exception {
		HttpResponse<String> response = post("Bearer " + token(subject(), ISSUER, List.of("account"), "mcp:tools"));

		assertThat(response.statusCode()).isEqualTo(401);
		assertThat(response.headers().firstValue("WWW-Authenticate").orElseThrow()).startsWith("Bearer error=\"invalid_token\"")
			.contains("resource_metadata=\"" + baseUrl() + "/.well-known/oauth-protected-resource/mcp\"");
	}

	@Test
	void aTokenWithNoAudienceAndATokenOfAnotherIssuerAreRefused() throws Exception {
		assertThat(post("Bearer " + token(subject(), ISSUER, null, "mcp:tools")).statusCode()).isEqualTo(401);
		assertThat(post("Bearer " + token(subject(), "http://evil.example/realms/plannu", List.of("plannu-mcp"), "mcp:tools")).statusCode())
			.isEqualTo(401);
	}

	@Test
	void theTokenOfTheWebAppOrTheMobileAppDoesNotOpenTheAssistantEndpoint() throws Exception {
		HttpResponse<String> response = post("Bearer " + token(subject(), ISSUER, List.of("plannu-api"), "openid email profile mcp:tools"));

		assertThat(response.statusCode()).isEqualTo(401);
		assertThat(response.headers().firstValue("WWW-Authenticate").orElseThrow()).startsWith("Bearer error=\"invalid_token\"");
	}

	@Test
	void theTokenOfAnAssistantDoesNotOpenTheRestApi() throws Exception {
		for (String path : List.of("/me", "/accounts", "/transactions?start=2026-01-01&end=2026-01-31")) {
			HttpResponse<String> response = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(baseUrl() + path))
				.header("Authorization", "Bearer " + connectorToken(subject())).GET().build(), HttpResponse.BodyHandlers.ofString());

			assertThat(response.statusCode()).as(path).isEqualTo(401);
		}
	}

	@Test
	void theDemoAccountIsRefusedOnTheEndpointEvenWithAValidToken() throws Exception {
		HttpResponse<String> response = post("Bearer " + connectorToken(DENIED_SUBJECT));

		assertThat(response.statusCode()).isEqualTo(403);
		assertThat(response.body()).contains("access_denied");
		assertThat(post("Bearer " + connectorToken(DENIED_SUBJECT.toUpperCase())).statusCode()).isEqualTo(403);
	}

	@Test
	void garbageInTheBearerIsRefused() throws Exception {
		assertThat(post("Bearer not-a-jwt").statusCode()).isEqualTo(401);
	}

	@Test
	void aTokenWithTheRightAudienceButWithoutTheConfiguredScopeGets403() throws Exception {
		HttpResponse<String> response = post("Bearer " + token(subject(), ISSUER, List.of("plannu-mcp"), "openid email profile"));

		assertThat(response.statusCode()).isEqualTo(403);
		assertThat(response.headers().firstValue("WWW-Authenticate").orElseThrow()).startsWith("Bearer error=\"insufficient_scope\"")
			.contains("scope=\"openid profile email mcp:tools\"");
	}

	@Test
	void aConnectorTokenOpensTheEndpoint() throws Exception {
		HttpResponse<String> response = post("Bearer " + connectorToken(subject()));

		assertThat(response.statusCode()).isEqualTo(200);
		assertThat(response.body()).contains("\"serverInfo\"").contains("plannu");
	}

	@Test
	void theMetadataIsPublicAndNamesTheAuthorizationServerTheScopeAndTheExactResource() throws Exception {
		HttpResponse<String> response = HttpClient.newHttpClient().send(
			HttpRequest.newBuilder(URI.create(baseUrl() + "/.well-known/oauth-protected-resource/mcp")).GET().build(),
			HttpResponse.BodyHandlers.ofString());

		assertThat(response.statusCode()).isEqualTo(200);
		JsonNode metadata = json.readTree(response.body());
		assertThat(metadata.path("resource").asText()).isEqualTo(baseUrl() + "/mcp");
		assertThat(metadata.path("authorization_servers").get(0).asText()).isEqualTo(ISSUER);
		// Only what the client of the assistants has: Claude asks for all of these, and one it lacks fails the whole login.
		assertThat(metadata.path("scopes_supported").valueStream().map(JsonNode::asText)).containsExactly("openid", "profile", "email", "mcp:tools");
		assertThat(metadata.path("bearer_methods_supported").get(0).asText()).isEqualTo("header");
		assertThat(metadata.path("tls_client_certificate_bound_access_tokens").asBoolean(true)).isFalse();
	}

	@Test
	void theRestApiStillRefusesTheTokenWithoutItsAudience() throws Exception {
		HttpResponse<String> response = HttpClient.newHttpClient().send(
			HttpRequest.newBuilder(URI.create(baseUrl() + "/me"))
				.header("Authorization", "Bearer " + token(subject(), ISSUER, List.of("account"), "mcp:tools")).GET().build(),
			HttpResponse.BodyHandlers.ofString());

		assertThat(response.statusCode()).isEqualTo(401);
	}

}
