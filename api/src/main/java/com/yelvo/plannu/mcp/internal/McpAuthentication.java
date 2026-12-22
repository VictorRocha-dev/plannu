package com.yelvo.plannu.mcp.internal;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.util.UrlUtils;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * The answers the MCP authorization spec asks for: 401 with {@code WWW-Authenticate: Bearer resource_metadata="...", scope="..."}
 * so the client finds the authorization server (RFC 9728), and 403 {@code insufficient_scope} for a valid token that was not
 * issued for the MCP endpoint. {@code error} appears only when a token was sent (RFC 6750, section 3.1).
 */
final class McpAuthentication implements AuthenticationEntryPoint, AccessDeniedHandler {

	static final String METADATA_PATH = "/.well-known/oauth-protected-resource";

	private final String scope;
	private final String resourceUrl;

	McpAuthentication(String scope, String resourceUrl) {
		this.scope = scope == null ? "" : scope.trim();
		this.resourceUrl = resourceUrl == null ? "" : resourceUrl.trim();
	}

	@Override
	public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException exception)
			throws IOException {
		StringBuilder challenge = new StringBuilder("Bearer");
		String separator = " ";
		if (exception instanceof OAuth2AuthenticationException oauth) {
			challenge.append(separator).append("error=\"").append(quoteSafe(oauth.getError().getErrorCode())).append('"');
			separator = ", ";
			if (exception instanceof InvalidBearerTokenException && oauth.getError().getDescription() != null) {
				challenge.append(separator).append("error_description=\"").append(quoteSafe(oauth.getError().getDescription())).append('"');
			}
		}
		challenge.append(separator).append("resource_metadata=\"").append(metadataUrl(request)).append('"').append(scopeParameter());
		reply(response, HttpStatus.UNAUTHORIZED, challenge.toString(), "unauthorized");
	}

	private String scopeParameter() {
		return scope.isEmpty() ? "" : ", scope=\"" + quoteSafe(scope) + "\"";
	}

	@Override
	public void handle(HttpServletRequest request, HttpServletResponse response, AccessDeniedException exception) throws IOException {
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		if (authentication == null || !authentication.isAuthenticated()) {
			commence(request, response, new org.springframework.security.authentication.InsufficientAuthenticationException("No token"));
			return;
		}
		String challenge = "Bearer error=\"insufficient_scope\"" + scopeParameter() + ", resource_metadata=\"" + metadataUrl(request) + "\"";
		reply(response, HttpStatus.FORBIDDEN, challenge, "insufficient_scope");
	}

	/** Where the metadata of this endpoint is served: the well-known path with the path of the endpoint appended. */
	String metadataUrl(HttpServletRequest request) {
		if (!resourceUrl.isEmpty()) {
			URI resource = URI.create(resourceUrl);
			String path = resource.getRawPath() == null ? "" : resource.getRawPath();
			return UriComponentsBuilder.fromUri(resource).replacePath(METADATA_PATH + path).replaceQuery(null).fragment(null).build().toUriString();
		}
		return UriComponentsBuilder.fromUriString(UrlUtils.buildFullRequestUrl(request))
			.replacePath(request.getContextPath() + METADATA_PATH + request.getRequestURI().substring(request.getContextPath().length()))
			.replaceQuery(null).fragment(null).build().toUriString();
	}

	private static void reply(HttpServletResponse response, HttpStatus status, String challenge, String error) throws IOException {
		response.setStatus(status.value());
		response.setHeader(HttpHeaders.WWW_AUTHENTICATE, challenge);
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		response.getWriter().write("{\"error\":\"" + error + "\"}");
	}

	private static String quoteSafe(String value) {
		return value.replace("\"", "'").replace("\\", "");
	}

}
