package com.yelvo.plannu.shared.security;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

/**
 * Turns the Keycloak realm roles of a token into Spring authorities ({@code ROLE_plannu-admin}). The roles come from the
 * {@code roles} claim that the realm's "plannu-realm-roles" mapper writes to the access token (infra/keycloak/realm-plannu.json);
 * nothing else in the token can grant one. The mapper is only on the plannu-web client, and /admin also checks that the token
 * was issued to it (claim {@code azp}), so a token of the mobile or MCP client never reaches the admin panel. The scopes keep working as before ({@code SCOPE_x}).
 */
public final class RealmRoles {

	public static final String CLAIM = "roles";
	public static final String ADMIN = "plannu-admin";
	/** The only client whose tokens may use /admin: the web app, where the admin signs in. */
	public static final String ADMIN_CLIENT = "plannu-web";

	private RealmRoles() {
	}

	/** The realm role, from a token issued to {@link #ADMIN_CLIENT}. */
	static AuthorizationManager<RequestAuthorizationContext> adminOfWebClient() {
		return (authentication, context) -> {
			Authentication auth = authentication.get();
			boolean admin = auth != null && auth.isAuthenticated() && auth.getAuthorities().stream()
				.anyMatch(a -> ("ROLE_" + ADMIN).equals(a.getAuthority()));
			boolean fromWeb = auth != null && auth.getPrincipal() instanceof Jwt jwt
				&& ADMIN_CLIENT.equals(jwt.getClaimAsString("azp"));
			return new AuthorizationDecision(admin && fromWeb);
		};
	}

	static JwtAuthenticationConverter converter() {
		JwtGrantedAuthoritiesConverter scopes = new JwtGrantedAuthoritiesConverter();
		Converter<Jwt, Collection<GrantedAuthority>> authorities = jwt -> {
			List<GrantedAuthority> all = new ArrayList<>(scopes.convert(jwt));
			List<String> roles = jwt.getClaimAsStringList(CLAIM);
			if (roles != null) {
				roles.forEach(role -> all.add(new SimpleGrantedAuthority("ROLE_" + role)));
			}
			return all;
		};
		JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
		converter.setJwtGrantedAuthoritiesConverter(authorities);
		return converter;
	}

}
