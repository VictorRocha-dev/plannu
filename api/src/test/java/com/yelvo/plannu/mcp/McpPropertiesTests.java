package com.yelvo.plannu.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** The scopes an assistant is told to ask for: what its client in the realm has, plus the one the endpoint demands. */
class McpPropertiesTests {

	private static List<String> scopes(String required, String... requested) {
		return new McpProperties("plannu-mcp", required, List.of(requested), "", List.of()).scopesToRequest();
	}

	@Test
	void withNoRequiredScopeOnlyTheRequestScopesAreAnnounced() {
		assertThat(scopes("", "openid", " profile ", "email")).containsExactly("openid", "profile", "email");
	}

	@Test
	void theRequiredScopeIsAddedOnce() {
		assertThat(scopes(" mcp:tools ", "openid")).containsExactly("openid", "mcp:tools");
		assertThat(scopes("openid", "openid", "")).containsExactly("openid");
	}

}
