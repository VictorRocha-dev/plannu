package com.yelvo.plannu.shared.demo;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/**
 * Tells whether the request in hand is the public demo. The answer comes from the signed token alone: the demo is whoever
 * holds a token issued to the demo client ({@code azp}), which only the web server can get (client credentials). Nothing
 * a visitor sends can make a request the demo, and nothing can make the demo anyone else.
 */
@Component
public class DemoCaller {

	private final DemoProperties properties;

	DemoCaller(DemoProperties properties) {
		this.properties = properties;
	}

	public boolean enabled() {
		return properties.enabled();
	}

	/** True when this token was issued to the demo client, whether or not the demo is switched on. */
	public boolean issuedToDemo(Jwt token) {
		return properties.clientId().equals(token.getClaimAsString("azp"));
	}

	/** True when the request being handled is the demo (outside a request, or for anyone else, false). */
	public boolean isDemo() {
		Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
		return properties.enabled() && authentication instanceof JwtAuthenticationToken jwt && issuedToDemo(jwt.getToken());
	}

}
