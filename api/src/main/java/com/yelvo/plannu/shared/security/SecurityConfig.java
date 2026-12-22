package com.yelvo.plannu.shared.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.ObjectMapper;

/**
 * The API is an OAuth2 resource server: Keycloak issues the tokens, this app only validates them.
 * Every route needs a valid JWT except the health probes, the API description and the Asaas webhook (its own token);
 * /admin/** also needs the realm role plannu-admin in a token issued to plannu-web.
 */
@Configuration(proxyBeanMethods = false)
class SecurityConfig {

	@Bean
	SecurityFilterChain apiSecurity(HttpSecurity http, ObjectMapper json) throws Exception {
		return http
			.authorizeHttpRequests(auth -> auth
				.requestMatchers("/actuator/health/**", "/actuator/info").permitAll()
				// The API description is public: the project is open source and every operation still needs a token.
				.requestMatchers("/v3/api-docs", "/v3/api-docs.yaml", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").permitAll()
				// Asaas has no session: this one route takes its own token (checked by the controller, 401 without it).
				.requestMatchers(HttpMethod.POST, "/billing/webhook").permitAll()
				// Deny by default: a route under /admin needs the realm role from a plannu-web token, so a new admin endpoint is closed to everyone else.
				.requestMatchers("/admin/**").access(RealmRoles.adminOfWebClient())
				.anyRequest().authenticated())
			.oauth2ResourceServer(oauth -> oauth
				.jwt(jwt -> jwt.jwtAuthenticationConverter(RealmRoles.converter()))
				.accessDeniedHandler(new ProblemAccessDeniedHandler(json)))
			// Stateless API called with Bearer tokens: no session, so no CSRF cookie to protect.
			.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.csrf(csrf -> csrf.disable())
			.build();
	}

}
