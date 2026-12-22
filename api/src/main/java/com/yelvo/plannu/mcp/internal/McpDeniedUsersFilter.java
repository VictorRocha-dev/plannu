package com.yelvo.plannu.mcp.internal;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Refuses the accounts that must never be driven by an assistant (the public demo): 403 {@code access_denied}, before any
 * tool runs, so not even the tool list is shown. Runs after the token is read.
 */
final class McpDeniedUsersFilter extends OncePerRequestFilter {

	private final Set<String> denied;

	McpDeniedUsersFilter(Iterable<String> emails) {
		this.denied = new java.util.HashSet<>();
		for (String email : emails) {
			if (email != null && !email.isBlank()) {
				denied.add(email.strip().toLowerCase(Locale.ROOT));
			}
		}
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		if (!denied.isEmpty() && authentication != null && authentication.getPrincipal() instanceof Jwt jwt
			&& jwt.getClaimAsString("email") != null && denied.contains(jwt.getClaimAsString("email").strip().toLowerCase(Locale.ROOT))) {
			response.setStatus(HttpStatus.FORBIDDEN.value());
			response.setContentType(MediaType.APPLICATION_JSON_VALUE);
			response.getWriter().write("{\"error\":\"access_denied\"}");
			return;
		}
		chain.doFilter(request, response);
	}

}
