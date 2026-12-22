package com.yelvo.plannu.mcp.internal;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;

/** The challenges a client reads to find the authorization server (RFC 9728) and to know what scope to ask for. */
class McpAuthenticationTests {

	private static MockHttpServletRequest request() {
		MockHttpServletRequest request = new MockHttpServletRequest("POST", "/mcp");
		request.setScheme("https");
		request.setServerName("api.example.com");
		request.setServerPort(443);
		return request;
	}

	@Test
	void withoutTokenTheChallengeNamesTheMetadataAndTheScope() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();

		new McpAuthentication("mcp:tools", "").commence(request(), response, new BadCredentialsException("x"));

		assertThat(response.getStatus()).isEqualTo(401);
		assertThat(response.getHeader("WWW-Authenticate"))
			.isEqualTo("Bearer resource_metadata=\"https://api.example.com/.well-known/oauth-protected-resource/mcp\", scope=\"mcp:tools\"");
	}

	@Test
	void withoutAScopeTheChallengeAsksForNone() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();

		new McpAuthentication("  ", "").commence(request(), response, new BadCredentialsException("x"));

		assertThat(response.getHeader("WWW-Authenticate"))
			.isEqualTo("Bearer resource_metadata=\"https://api.example.com/.well-known/oauth-protected-resource/mcp\"");
	}

	@Test
	void aBadTokenSaysWhyWithoutEchoingIt() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();

		new McpAuthentication(null, "").commence(request(), response, new InvalidBearerTokenException("The aud claim is not valid"));

		assertThat(response.getHeader("WWW-Authenticate")).startsWith("Bearer error=\"invalid_token\", error_description=\"The aud claim is not valid\", resource_metadata=");
		assertThat(response.getContentAsString()).doesNotContain("aud claim");
	}

	@Test
	void anOAuthErrorWithoutDescriptionStillAnswers401() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();

		new McpAuthentication("mcp:tools", "").commence(request(), response,
			new OAuth2AuthenticationException(new org.springframework.security.oauth2.core.OAuth2Error("invalid_request")));

		assertThat(response.getStatus()).isEqualTo(401);
		assertThat(response.getHeader("WWW-Authenticate")).startsWith("Bearer error=\"invalid_request\", resource_metadata=");
	}

	@Test
	void aConfiguredResourceUrlWinsOverTheRequestAndALackingScopeIs403() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();
		SecurityContextHolder.getContext().setAuthentication(new TestingAuthenticationToken("someone", "token", "SCOPE_other"));
		try {
			new McpAuthentication("mcp:tools", "https://api.plannu.app/mcp").handle(request(), response, new AccessDeniedException("no"));
		}
		finally {
			SecurityContextHolder.clearContext();
		}

		assertThat(response.getStatus()).isEqualTo(403);
		assertThat(response.getHeader("WWW-Authenticate")).isEqualTo(
			"Bearer error=\"insufficient_scope\", scope=\"mcp:tools\", resource_metadata=\"https://api.plannu.app/.well-known/oauth-protected-resource/mcp\"");
	}

	@Test
	void accessDeniedWithNobodySignedInIsAskedToSignInInstead() throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();
		SecurityContextHolder.clearContext();

		new McpAuthentication("mcp:tools", "").handle(request(), response, new AccessDeniedException("no"));

		assertThat(response.getStatus()).isEqualTo(401);
	}

}
