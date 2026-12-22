package com.yelvo.plannu.shared.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Real tokens through the real decoder (the other tests skip it with a mock JWT): the key set is served by a local server, the
 * issuer is the configured one. Keycloak puts "plannu-api" in the audience of the tokens of plannu-web and plannu-mobile
 * (infra/keycloak/realm-plannu.json); a token of the same realm made for another client must not open this API.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AudienceValidationTests {

	private static final String ISSUER = "http://localhost:8180/realms/plannu";
	private static final RSAKey KEY = key();
	private static final HttpServer KEYS = keyServer();

	@Autowired
	private MockMvc mvc;

	private static RSAKey key() {
		try {
			return new RSAKeyGenerator(2048).keyID("test-key").generate();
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
	}

	@AfterAll
	static void stop() {
		KEYS.stop(0);
	}

	private static String token(String issuer, List<String> audience) throws Exception {
		JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder().issuer(issuer).subject("user-" + UUID.randomUUID())
			.claim("email", "audience@example.com").claim("name", "Audience Test")
			.issueTime(Date.from(Instant.now())).expirationTime(Date.from(Instant.now().plusSeconds(300)));
		if (audience != null) {
			claims.audience(audience);
		}
		SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(KEY.getKeyID()).build(), claims.build());
		jwt.sign(new RSASSASigner(KEY));
		return jwt.serialize();
	}

	@Test
	void acceptsATokenMadeForThisApi() throws Exception {
		mvc.perform(get("/me").header("Authorization", "Bearer " + token(ISSUER, List.of("plannu-api", "account"))))
			.andExpect(status().isOk());
	}

	@Test
	void refusesATokenOfTheRealmMadeForAnotherAudience() throws Exception {
		mvc.perform(get("/me").header("Authorization", "Bearer " + token(ISSUER, List.of("account"))))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void refusesATokenWithNoAudience() throws Exception {
		mvc.perform(get("/me").header("Authorization", "Bearer " + token(ISSUER, null))).andExpect(status().isUnauthorized());
	}

	@Test
	void stillRefusesAnotherIssuer() throws Exception {
		mvc.perform(get("/me").header("Authorization", "Bearer " + token("http://evil.example/realms/plannu", List.of("plannu-api"))))
			.andExpect(status().isUnauthorized());
	}

}
