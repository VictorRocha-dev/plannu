package com.yelvo.plannu.identity.internal.web;

import com.yelvo.plannu.identity.internal.services.IdentityService;
import com.yelvo.plannu.identity.internal.services.RequestIdentityContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Optional;
import java.util.UUID;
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

	WorkspaceInterceptor(IdentityService identityService, RequestIdentityContext context) {
		this.identityService = identityService;
		this.context = context;
	}

	@Override
	public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
		context.clear();
		// Public routes (health, API docs) carry no token: nothing to resolve.
		if (!(SecurityContextHolder.getContext().getAuthentication() instanceof JwtAuthenticationToken authentication)) {
			return true;
		}
		Jwt jwt = authentication.getToken();
		String subject = jwt.getSubject();
		// Keycloak puts e-mail and name in the token with the default scopes; fall back so a bare token still works.
		String email = firstNonBlank(jwt.getClaimAsString("email"), jwt.getClaimAsString("preferred_username"), subject);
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

	private static String firstNonBlank(String... candidates) {
		for (String candidate : candidates) {
			if (candidate != null && !candidate.isBlank()) {
				return candidate;
			}
		}
		throw new IllegalArgumentException("Token has no usable subject, e-mail or name");
	}

}
