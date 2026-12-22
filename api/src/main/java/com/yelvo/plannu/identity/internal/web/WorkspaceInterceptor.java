package com.yelvo.plannu.identity.internal.web;

import com.yelvo.plannu.identity.internal.services.IdentityService;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import com.yelvo.plannu.shared.demo.DemoCaller;
import com.yelvo.plannu.shared.demo.DemoIdentity;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * Runs after Spring Security, before the controller: provisions the user on the first request, picks the workspace
 * (X-Workspace-Id or the personal one), checks membership and binds the result to the thread for the rest of the request.
 * An interceptor, not a servlet filter, so its exceptions become problem+json through the normal MVC error handling.
 */
class WorkspaceInterceptor implements HandlerInterceptor {

	static final String WORKSPACE_HEADER = "X-Workspace-Id";

	private final IdentityService identityService;
	private final RequestIdentityContext context;
	private final DemoCaller demo;

	WorkspaceInterceptor(IdentityService identityService, RequestIdentityContext context, DemoCaller demo) {
		this.identityService = identityService;
		this.context = context;
		this.demo = demo;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		context.clear();
		// Public routes (health, API docs) carry no token: nothing to resolve.
		if (!(SecurityContextHolder.getContext().getAuthentication() instanceof JwtAuthenticationToken authentication)) {
			return true;
		}
		Jwt jwt = authentication.getToken();
		if (demo.issuedToDemo(jwt)) {
			// The demo is one fixed identity whatever the token says about its subject; with the demo off its token opens nothing.
			if (!demo.enabled()) {
				throw invalidToken();
			}
			context.bind(identityService.resolve(DemoIdentity.SUBJECT, DemoIdentity.EMAIL, DemoIdentity.NAME, requestedWorkspace(request)));
			return true;
		}
		String subject = jwt.getSubject();
		// Keycloak puts e-mail and name in the token with the default scopes; fall back so a bare token still works.
		String email = firstNonBlank(jwt.getClaimAsString("email"), jwt.getClaimAsString("preferred_username"), subject);
		// A token that names nobody cannot be given an account.
		if (email == null) {
			throw invalidToken();
		}
		String name = firstNonBlank(jwt.getClaimAsString("name"), jwt.getClaimAsString("preferred_username"), email);
		context.bind(identityService.resolve(subject, email, name, requestedWorkspace(request)));
		return true;
	}

	@Override
	public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
		context.clear();
	}

	private static Optional<UUID> requestedWorkspace(HttpServletRequest request) {
		String header = request.getHeader(WORKSPACE_HEADER);
		if (header == null || header.isBlank()) {
			return Optional.empty();
		}
		try {
			return Optional.of(UUID.fromString(header.trim()));
		}
		catch (IllegalArgumentException e) {
			ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
				WORKSPACE_HEADER + " must be a UUID.");
			problem.setTitle("Invalid workspace id");
			throw new ErrorResponseException(HttpStatus.BAD_REQUEST, problem, e);
		}
	}

	/** The first candidate with text, or null. */
	private static String firstNonBlank(String... candidates) {
		for (String candidate : candidates) {
			if (candidate != null && !candidate.isBlank()) {
				return candidate;
			}
		}
		return null;
	}

	/** 401 with the challenge of RFC 6750, as problem+json like every other error. */
	private static ErrorResponseException invalidToken() {
		ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, "The token does not identify a user.");
		problem.setTitle("Invalid token");
		HttpHeaders challenge = new HttpHeaders();
		challenge.set(HttpHeaders.WWW_AUTHENTICATE, "Bearer error=\"invalid_token\"");
		return new ErrorResponseException(HttpStatus.UNAUTHORIZED, problem, null) {
			@Override
			public HttpHeaders getHeaders() {
				return challenge;
			}
		};
	}

}
