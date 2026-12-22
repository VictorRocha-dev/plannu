package com.yelvo.plannu.shared.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Which claim of the token makes someone an admin: only the one the realm's role mapper writes.
 */
class RealmRolesTests {

	private static List<String> authorities(Map<String, Object> claims) {
		Jwt jwt = Jwt.withTokenValue("t").header("alg", "none").subject("s").issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60))
			.claims(c -> c.putAll(claims)).build();
		return RealmRoles.converter().convert(jwt).getAuthorities().stream().map(GrantedAuthority::getAuthority).toList();
	}

	@Test
	void theRolesClaimBecomesRoleAuthoritiesNextToTheScopes() {
		assertThat(authorities(Map.of("roles", List.of("plannu-admin", "other"), "scope", "openid email")))
			.contains("ROLE_plannu-admin", "ROLE_other", "SCOPE_openid", "SCOPE_email");
	}

	@Test
	void withoutTheClaimThereAreNoRolesAndOtherClaimsGrantNothing() {
		assertThat(authorities(Map.of("scope", "openid"))).contains("SCOPE_openid").noneMatch(a -> a.startsWith("ROLE_"));
		assertThat(authorities(Map.of("realm_access", Map.of("roles", List.of("plannu-admin")), "plannu-admin", true))).noneMatch(a -> a.startsWith("ROLE_"));
	}

	@Test
	void adminOpensOnlyForATokenIssuedToTheWebClient() {
		var manager = RealmRoles.adminOfWebClient();
		assertThat(manager.authorize(() -> auth(Map.of("roles", List.of("plannu-admin"), "azp", "plannu-web")), null).isGranted()).isTrue();
		assertThat(manager.authorize(() -> auth(Map.of("roles", List.of("plannu-admin"), "azp", "plannu-mobile")), null).isGranted()).isFalse();
		assertThat(manager.authorize(() -> auth(Map.of("roles", List.of("plannu-admin"))), null).isGranted()).isFalse();
		assertThat(manager.authorize(() -> auth(Map.of("azp", "plannu-web")), null).isGranted()).isFalse();
		assertThat(manager.authorize(() -> null, null).isGranted()).isFalse();
	}

	private static Authentication auth(Map<String, Object> claims) {
		Jwt jwt = Jwt.withTokenValue("t").header("alg", "none").subject("s").issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60))
			.claims(c -> c.putAll(claims)).build();
		return RealmRoles.converter().convert(jwt);
	}

	/** The realm file: the role mapper is on the web client only, so a mobile or MCP token never carries the admin role. */
	@Test
	void onlyThePlannuWebClientOfTheRealmHasTheRolesMapper() throws Exception {
		JsonNode realm = new JsonMapper().readTree(Files.readString(Path.of("..", "infra", "keycloak", "realm-plannu.json")));
		for (JsonNode client : realm.get("clients")) {
			boolean hasRoles = false;
			for (JsonNode mapper : client.path("protocolMappers")) {
				hasRoles |= "plannu-realm-roles".equals(mapper.path("name").asString());
			}
			assertThat(hasRoles).as(client.get("clientId").asString()).isEqualTo("plannu-web".equals(client.get("clientId").asString()));
		}
	}

}
