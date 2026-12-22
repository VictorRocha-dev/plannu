package com.yelvo.plannu.billing.internal.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.yelvo.plannu.TestcontainersConfiguration;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.CurrentUser;
import com.yelvo.plannu.shared.demo.DemoCaller;
import com.yelvo.plannu.shared.web.ProblemException;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.function.HandlerFunction;

/**
 * The write guard in front of the endpoints that are not controllers: the MCP server is a functional endpoint, always a POST,
 * and the demo may not use it at all, whatever its method.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@TestPropertySource(properties = "plannu.demo.enabled=true")
class WriteAccessInterceptorDemoTests {

	@Autowired
	private DemoCaller demo;

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	private static void signInAs(String client) {
		Jwt token = new Jwt("t", Instant.now(), Instant.now().plusSeconds(60), Map.of("alg", "none"), Map.of("sub", "x", "azp", client));
		SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(token));
	}

	private WriteAccessInterceptor interceptor() {
		return new WriteAccessInterceptor(mock(SubscriptionService.class), mock(CurrentUser.class), demo);
	}

	@Test
	void theMcpEndpointIsClosedToTheDemoWhateverTheMethod() {
		signInAs("plannu-demo");
		HandlerFunction<?> mcp = request -> null;
		for (String method : new String[] {"POST", "GET", "DELETE"}) {
			MockHttpServletRequest request = new MockHttpServletRequest(method, "/mcp");
			assertThatThrownBy(() -> interceptor().preHandle(request, new MockHttpServletResponse(), mcp))
				.isInstanceOfSatisfying(ProblemException.class, e -> assertThat(e.getBody().getProperties()).containsEntry("code", "demo_read_only"));
		}
	}

	@Test
	void aPersonOnTheMcpEndpointIsNotTheDemosBusiness() {
		signInAs("plannu-web");
		HandlerFunction<?> mcp = request -> null;
		MockHttpServletRequest request = new MockHttpServletRequest("POST", "/mcp");
		request.setAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE, "/mcp");

		// The subscription is asked by the tools themselves: the guard lets it through (billing is on by default, nobody is read only here).
		assertThat(interceptor().preHandle(request, new MockHttpServletResponse(), mcp)).isTrue();
	}

	@Test
	void theDemoIsOnlyThoseWhoseTokenWasIssuedToTheDemoClient() {
		assertThat(demo.isDemo()).isFalse();
		signInAs("plannu-web");
		assertThat(demo.isDemo()).isFalse();
		signInAs("plannu-demo");
		assertThat(demo.isDemo()).isTrue();
	}

}
