package com.yelvo.plannu.billing.internal.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yelvo.plannu.billing.internal.config.BillingProperties;
import jakarta.servlet.ServletInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockFilterChain;

/**
 * The filter on its own: the decoded path decides, the token is checked before the body, and what the controller reads is the
 * same bytes that were counted.
 */
class WebhookBodyLimitFilterTests {

	private static final String TOKEN = "a-webhook-token-with-more-than-32-characters";

	private static BillingProperties properties(boolean enabled) {
		return new BillingProperties(enabled, List.of(), Duration.ofSeconds(30), 1990, 19900, Duration.ofSeconds(5),
			new BillingProperties.Asaas("sandbox", null, "key", TOKEN, Duration.ofSeconds(10), Duration.ofSeconds(60)),
			new BillingProperties.Limits(5, 20, 300, 10));
	}

	private static MockHttpServletRequest post(String servletPath, byte[] body, String token) {
		MockHttpServletRequest request = new MockHttpServletRequest("POST", servletPath);
		request.setServletPath(servletPath);
		request.setContent(body);
		if (token != null) {
			request.addHeader("asaas-access-token", token);
		}
		return request;
	}

	@Test
	void theControllerReadsTheSameBytesThatWereCounted() throws Exception {
		MockHttpServletRequest request = post("/billing/webhook", "{\"id\":1}".getBytes(StandardCharsets.UTF_8), TOKEN);
		MockHttpServletResponse response = new MockHttpServletResponse();
		AtomicReference<String> seen = new AtomicReference<>();
		new WebhookBodyLimitFilter(properties(true)).doFilter(request, response, (req, res) -> {
			ServletInputStream in = ((jakarta.servlet.http.HttpServletRequest) req).getInputStream();
			assertThat(in.isReady()).isTrue();
			assertThat(in.isFinished()).isFalse();
			byte[] first = new byte[1];
			assertThat(in.read(first, 0, 1)).isEqualTo(1);
			StringBuilder rest = new StringBuilder(new String(first, StandardCharsets.UTF_8));
			for (int c = in.read(); c != -1; c = in.read()) {
				rest.append((char) c);
			}
			assertThat(in.isFinished()).isTrue();
			assertThatThrownBy(() -> in.setReadListener(null)).isInstanceOf(UnsupportedOperationException.class);
			seen.set(rest.toString());
		});

		assertThat(seen.get()).isEqualTo("{\"id\":1}");
		assertThat(response.getStatus()).isEqualTo(200);
	}

	@Test
	void aWrongTokenIsRefusedBeforeTheBodyIsRead() throws Exception {
		MockHttpServletRequest request = post("/billing/webhook", new byte[100 * 1024], "nope");
		MockHttpServletResponse response = new MockHttpServletResponse();
		MockFilterChain chain = new MockFilterChain();

		new WebhookBodyLimitFilter(properties(true)).doFilter(request, response, chain);

		assertThat(response.getStatus()).isEqualTo(401);
		assertThat(chain.getRequest()).isNull();
	}

	@Test
	void aBodyOverTheLimitIsRefusedWhateverItDeclared() throws Exception {
		MockHttpServletRequest declared = post("/billing/webhook", new byte[70 * 1024], TOKEN);
		MockHttpServletResponse first = new MockHttpServletResponse();
		new WebhookBodyLimitFilter(properties(true)).doFilter(declared, first, new MockFilterChain());
		assertThat(first.getStatus()).isEqualTo(413);

		// No declared length: the bytes really read decide.
		MockHttpServletRequest undeclared = new MockHttpServletRequest("POST", "/billing/webhook") {
			@Override
			public long getContentLengthLong() {
				return -1;
			}
		};
		undeclared.setServletPath("/billing/webhook");
		undeclared.setContent(new byte[70 * 1024]);
		undeclared.addHeader("asaas-access-token", TOKEN);
		MockHttpServletResponse second = new MockHttpServletResponse();
		MockFilterChain chain = new MockFilterChain();
		new WebhookBodyLimitFilter(properties(true)).doFilter(undeclared, second, chain);
		assertThat(second.getStatus()).isEqualTo(413);
		assertThat(chain.getRequest()).isNull();
	}

	@Test
	void whenBillingIsOffTheTokenIsNotAskedButTheBodyIsStillCapped() throws Exception {
		MockHttpServletResponse ok = new MockHttpServletResponse();
		MockFilterChain through = new MockFilterChain();
		new WebhookBodyLimitFilter(properties(false)).doFilter(post("/billing/webhook", new byte[10], null), ok, through);
		assertThat(through.getRequest()).isNotNull();

		MockHttpServletResponse big = new MockHttpServletResponse();
		new WebhookBodyLimitFilter(properties(false)).doFilter(post("/billing/webhook", new byte[70 * 1024], null), big, new MockFilterChain());
		assertThat(big.getStatus()).isEqualTo(413);
	}

	@Test
	void onlyThePostOfTheDecodedPathIsFiltered() throws Exception {
		WebhookBodyLimitFilter filter = new WebhookBodyLimitFilter(properties(true));
		MockHttpServletResponse response = new MockHttpServletResponse();
		MockFilterChain chain = new MockFilterChain();

		filter.doFilter(post("/billing/subscribe", new byte[70 * 1024], null), response, chain);
		MockHttpServletRequest get = new MockHttpServletRequest("GET", "/billing/webhook");
		get.setServletPath("/billing/webhook");
		filter.doFilter(get, response, new MockFilterChain());

		assertThat(response.getStatus()).isEqualTo(200);
		assertThat(chain.getRequest()).isNotNull();
		MockHttpServletRequest withInfo = new MockHttpServletRequest("POST", "/billing/webhook");
		withInfo.setPathInfo("/billing/webhook");
		assertThat(WebhookBodyLimitFilter.decodedPath(withInfo)).isEqualTo("/billing/webhook");
	}

}
