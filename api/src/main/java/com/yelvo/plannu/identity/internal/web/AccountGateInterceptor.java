package com.yelvo.plannu.identity.internal.web;

import com.yelvo.plannu.identity.internal.entities.UserAccount;
import com.yelvo.plannu.identity.internal.services.AccountProblem;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

/**
 * The one place that closes an account that is waiting to be deleted: every request answers 403 problem+json with the code
 * {@code account_deletion_scheduled} and the date, except {@link #ALLOWED}. Deny by default, so an endpoint added tomorrow is
 * closed without anyone remembering to; the allow list names the mapping (the pattern the handler was registered with, never the
 * text of the URL) and a test walks every mapped endpoint. Reads are refused too: the person asked to leave, the only things
 * left are seeing the date, taking the data away and changing their mind. Runs after the identity interceptor (which says who
 * is calling) and before billing's guard.
 */
class AccountGateInterceptor implements HandlerInterceptor {

	/** What a scheduled account may still do, as "METHOD pattern". */
	static final Set<String> ALLOWED = Set.of(
		"GET /me",
		"POST /me/restore",
		"GET /export/data",
		"GET /export/transactions");

	private final RequestIdentityContext context;

	AccountGateInterceptor(RequestIdentityContext context) {
		this.context = context;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		// Routes without a token (health, API docs, the Asaas webhook) belong to nobody.
		if (!(SecurityContextHolder.getContext().getAuthentication() instanceof JwtAuthenticationToken)) {
			return true;
		}
		Optional<UserAccount> account = context.account();
		if (account.isEmpty() || !account.get().deletionScheduled()) {
			return true;
		}
		String pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) instanceof String s ? s : null;
		if (pattern != null && ALLOWED.contains(request.getMethod().toUpperCase(Locale.ROOT) + " " + pattern)) {
			return true;
		}
		throw AccountProblem.deletionScheduled(account.get().deletionScheduledFor());
	}

}
