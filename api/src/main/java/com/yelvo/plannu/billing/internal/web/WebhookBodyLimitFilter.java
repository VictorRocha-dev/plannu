package com.yelvo.plannu.billing.internal.web;

import com.yelvo.plannu.billing.internal.config.BillingProperties;
import com.yelvo.plannu.billing.internal.rules.WebhookRules;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * The webhook is a public route, so before anything reads its body: the token is checked, and at most {@link #MAX_BYTES} are
 * read. An Asaas event is a few KB. The route is recognised by the decoded path, the way Spring MVC and Spring Security see
 * it ({@code /billing/%77ebhook} is the webhook too); a body is counted as it is read, whatever its declared length
 * (a chunked body has none), and kept so the controller reads the same bytes.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
class WebhookBodyLimitFilter extends OncePerRequestFilter {

	static final long MAX_BYTES = 64 * 1024;
	private static final String PATH = "/billing/webhook";

	private final BillingProperties properties;

	WebhookBodyLimitFilter(BillingProperties properties) {
		this.properties = properties;
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		return !("POST".equals(request.getMethod()) && PATH.equals(decodedPath(request)));
	}

	/** The servlet container's decoded and normalised path (no context path, no ;params, no percent escapes). */
	static String decodedPath(HttpServletRequest request) {
		String servletPath = request.getServletPath() == null ? "" : request.getServletPath();
		String info = request.getPathInfo() == null ? "" : request.getPathInfo();
		return servletPath + info;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		if (properties.enabled() && !WebhookRules.tokenMatches(request.getHeader("asaas-access-token"), properties.asaas().webhookToken())) {
			refuse(response, HttpStatus.UNAUTHORIZED);
			return;
		}
		long declared = request.getContentLengthLong();
		if (declared > MAX_BYTES) {
			refuse(response, HttpStatus.CONTENT_TOO_LARGE);
			return;
		}
		// Never more than the limit plus one byte is read, so the body is also refused when its length was not declared.
		byte[] body = request.getInputStream().readNBytes((int) MAX_BYTES + 1);
		if (body.length > MAX_BYTES) {
			refuse(response, HttpStatus.CONTENT_TOO_LARGE);
			return;
		}
		chain.doFilter(new Replayed(request, body), response);
	}

	private static void refuse(HttpServletResponse response, HttpStatus status) throws IOException {
		response.setStatus(status.value());
		response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
		response.getWriter().write("{\"status\":" + status.value() + ",\"title\":\"" + status.getReasonPhrase() + "\"}");
	}

	/** The request with the body that was already read, so the controller sees the same bytes. */
	private static final class Replayed extends HttpServletRequestWrapper {

		private final byte[] body;

		Replayed(HttpServletRequest request, byte[] body) {
			super(request);
			this.body = body;
		}

		@Override
		public ServletInputStream getInputStream() {
			ByteArrayInputStream in = new ByteArrayInputStream(body);
			return new ServletInputStream() {
				@Override
				public int read() {
					return in.read();
				}

				@Override
				public int read(byte[] b, int off, int len) {
					return in.read(b, off, len);
				}

				@Override
				public boolean isFinished() {
					return in.available() == 0;
				}

				@Override
				public boolean isReady() {
					return true;
				}

				@Override
				public void setReadListener(ReadListener listener) {
					throw new UnsupportedOperationException("The webhook body is read synchronously");
				}
			};
		}

	}

}
