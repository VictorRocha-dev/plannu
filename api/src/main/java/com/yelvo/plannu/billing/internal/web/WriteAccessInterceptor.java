package com.yelvo.plannu.billing.internal.web;

import com.yelvo.plannu.billing.internal.rules.Access;
import com.yelvo.plannu.billing.internal.rules.WritePolicy;
import com.yelvo.plannu.billing.internal.services.SubscriptionService;
import com.yelvo.plannu.identity.CurrentUser;
import com.yelvo.plannu.shared.demo.DemoCaller;
import com.yelvo.plannu.shared.web.ProblemException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;
import org.springframework.web.servlet.function.HandlerFunction;

/**
 * The one place that blocks writes when the subscription only allows reading: answers 402 problem+json with the code
 * {@code subscription_required}. Runs after the identity interceptor (which says who is calling) and before every controller.
 * What counts as a write is {@link WritePolicy}. Reads do not even look at the subscription.
 */
class WriteAccessInterceptor implements HandlerInterceptor {

	static final String CODE = "subscription_required";
	static final String MESSAGE = "Sua assinatura venceu. Assine para continuar editando.";
	static final String DEMO_CODE = "demo_read_only";
	static final String DEMO_MESSAGE = "Esta é uma demonstração. Nada é salvo.";

	private final SubscriptionService subscriptions;
	private final CurrentUser currentUser;
	private final DemoCaller demo;

	WriteAccessInterceptor(SubscriptionService subscriptions, CurrentUser currentUser, DemoCaller demo) {
		this.subscriptions = subscriptions;
		this.currentUser = currentUser;
		this.demo = demo;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		if (demo.isDemo()) {
			refuseDemo(request, handler);
			return true;
		}
		// A server you host yourself never blocks; routes without a token (health, the webhook) have nobody to check.
		if (!subscriptions.enabled() || !(SecurityContextHolder.getContext().getAuthentication() instanceof JwtAuthenticationToken)) {
			return true;
		}
		// A functional endpoint (the MCP server at /mcp) is always a POST, so the method says nothing: its write tools ask
		// the subscription themselves, through the WriteGuard of this module.
		if (handler instanceof HandlerFunction<?>) {
			return true;
		}
		String pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) instanceof String s ? s : null;
		if (WritePolicy.needsFullAccess(request.getMethod(), pattern) && subscriptions.accessOf(currentUser.require()) == Access.READ_ONLY) {
			throw ProblemException.paymentRequired(CODE, MESSAGE);
		}
		return true;
	}

	/** The demo reads and nothing else. A functional endpoint (the MCP server) is closed to it whatever its method. */
	private static void refuseDemo(HttpServletRequest request, Object handler) {
		String pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE) instanceof String s ? s : null;
		if (handler instanceof HandlerFunction<?> || WritePolicy.refusedToDemo(request.getMethod(), pattern)) {
			throw ProblemException.paymentRequired(DEMO_CODE, DEMO_MESSAGE);
		}
	}

}
