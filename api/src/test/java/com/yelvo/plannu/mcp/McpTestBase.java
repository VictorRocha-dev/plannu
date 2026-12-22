package com.yelvo.plannu.mcp;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import com.yelvo.plannu.TestcontainersConfiguration;
import io.modelcontextprotocol.client.McpClient;
import io.modelcontextprotocol.client.McpSyncClient;
import io.modelcontextprotocol.client.transport.HttpClientStreamableHttpTransport;
import io.modelcontextprotocol.spec.McpSchema.CallToolResult;
import io.modelcontextprotocol.spec.McpSchema.TextContent;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Real HTTP, real tokens through the real decoder, a real MCP client: what Claude does, against a throwaway Postgres. The
 * key set is served by a local server, the issuer is the configured one. Every {@link #newUser()} is a new person with a
 * workspace of their own, so tests never see each other's data.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
public abstract class McpTestBase {

	protected static final String ISSUER = "http://localhost:8180/realms/plannu";
	private static final RSAKey KEY = key();
	/** One key server for the whole test JVM: Spring caches the context (and its jwk-set-uri) across test classes, so it is never stopped. */
	private static final HttpServer KEYS = keyServer();

	@LocalServerPort
	private int port;
	@Autowired
	protected ObjectMapper json;

	private static RSAKey key() {
		try {
			return new RSAKeyGenerator(2048).keyID("mcp-test-key").generate();
		}
		catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

	private static HttpServer keyServer() {
		try {
			HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
			byte[] body = new JWKSet(KEY.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
			server.createContext("/jwks", exchange -> {
				exchange.getResponseHeaders().add("Content-Type", "application/json");
				exchange.sendResponseHeaders(200, body.length);
				exchange.getResponseBody().write(body);
				exchange.close();
			});
			server.start();
			return server;
		}
		catch (Exception e) {
			throw new IllegalStateException(e);
		}
	}

	@DynamicPropertySource
	static void keySet(DynamicPropertyRegistry registry) {
		registry.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri",
			() -> "http://127.0.0.1:" + KEYS.getAddress().getPort() + "/jwks");
		registry.add("plannu.mcp.scope", () -> "mcp:tools");
		registry.add("plannu.mcp.denied-emails", () -> DENIED_SUBJECT + "@example.com");
	}

	/** The e-mail of this subject is refused on /mcp (the public demo account of the real server). */
	protected static final String DENIED_SUBJECT = "demo-account";

	protected String baseUrl() {
		return "http://localhost:" + port;
	}

	/** A signed token of the realm: the audience and the scope are the ones Keycloak gives a connector unless changed. */
	protected static String token(String subject, String issuer, List<String> audience, String scope) throws Exception {
		JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder().issuer(issuer).subject(subject)
			.claim("email", subject + "@example.com").claim("name", "Test " + subject)
			.issueTime(Date.from(Instant.now())).expirationTime(Date.from(Instant.now().plusSeconds(600)));
		if (audience != null) {
			claims.audience(audience);
		}
		if (scope != null) {
			claims.claim("scope", scope);
		}
		SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(KEY.getKeyID()).build(), claims.build());
		jwt.sign(new RSASSASigner(KEY));
		return jwt.serialize();
	}

	protected static String connectorToken(String subject) throws Exception {
		return token(subject, ISSUER, List.of("plannu-mcp", "account"), "openid email profile mcp:tools");
	}

	protected McpUser newUser() throws Exception {
		return new McpUser("user-" + UUID.randomUUID());
	}

	/** A person with the assistant connected: calls tools through the MCP client over HTTP. */
	protected final class McpUser {

		private final String subject;
		private final McpSyncClient client;

		McpUser(String subject) throws Exception {
			this.subject = subject;
			String bearer = connectorToken(subject);
			this.client = McpClient.sync(HttpClientStreamableHttpTransport.builder(baseUrl()).endpoint("/mcp")
				.httpRequestCustomizer((builder, method, uri, body, context) -> builder.header("Authorization", "Bearer " + bearer))
				.build()).requestTimeout(Duration.ofSeconds(30)).build();
			client.initialize();
		}

		public String subject() {
			return subject;
		}

		public McpSyncClient client() {
			return client;
		}

		/** Calls a tool and returns the raw result (check isError yourself). */
		public CallToolResult raw(String tool, Map<String, Object> arguments) {
			return client.callTool(new io.modelcontextprotocol.spec.McpSchema.CallToolRequest(tool, arguments));
		}

		/** Calls a tool that must succeed and returns its JSON. */
		public JsonNode call(String tool, Map<String, Object> arguments) {
			CallToolResult result = raw(tool, arguments);
			if (Boolean.TRUE.equals(result.isError())) {
				throw new AssertionError(tool + " failed: " + text(result));
			}
			return json.readTree(text(result));
		}

		public JsonNode call(String tool) {
			return call(tool, Map.of());
		}

		/** Calls a tool that must fail and returns the JSON of its error. */
		public JsonNode fail(String tool, Map<String, Object> arguments) {
			CallToolResult result = raw(tool, arguments);
			if (!Boolean.TRUE.equals(result.isError())) {
				throw new AssertionError(tool + " should have failed but answered: " + text(result));
			}
			return json.readTree(text(result));
		}

		/** Calls a tool that must fail before reaching the services (the input does not fit the schema) and returns the text. */
		public String failText(String tool, Map<String, Object> arguments) {
			CallToolResult result = raw(tool, arguments);
			if (!Boolean.TRUE.equals(result.isError())) {
				throw new AssertionError(tool + " should have failed but answered: " + text(result));
			}
			return text(result);
		}

		public String id(String tool, Map<String, Object> arguments) {
			return call(tool, arguments).path("id").asText();
		}

		public void close() {
			client.closeGracefully();
		}

	}

	protected static String text(CallToolResult result) {
		return ((TextContent) result.content().get(0)).text();
	}

}
