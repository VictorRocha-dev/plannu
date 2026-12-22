package com.yelvo.plannu.shared.security;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;

/**
 * Turns the Keycloak realm roles of a token into Spring authorities ({@code ROLE_plannu-admin}). The roles come from the
 * {@code roles} claim that the realm's "plannu-realm-roles" mapper writes to the access token (infra/keycloak/realm-plannu.json);
 * nothing else in the token can grant one. The scopes keep working as before ({@code SCOPE_x}).
 */
public final class RealmRoles {

	public static final String CLAIM = "roles";
	public static final String ADMIN = "plannu-admin";

	private RealmRoles() {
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
