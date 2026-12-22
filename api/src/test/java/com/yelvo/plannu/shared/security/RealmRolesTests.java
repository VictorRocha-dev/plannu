package com.yelvo.plannu.shared.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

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

}
