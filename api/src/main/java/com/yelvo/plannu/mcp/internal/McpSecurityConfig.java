package com.yelvo.plannu.mcp.internal;

import com.yelvo.plannu.mcp.McpProperties;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.authorization.AuthenticatedAuthorizationManager;
import org.springframework.security.authorization.AuthorityAuthorizationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimNames;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.SupplierJwtDecoder;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;

/**
 * The MCP endpoint is a resource server of its own kind, in front of the one of the REST API (SecurityConfig): same issuer
 * and signature, but its own audience (plannu-mcp), so the token of the web app does not open it and the token given to an
 * assistant does not open the REST API; plus an optional scope. Also serves the Protected Resource Metadata of RFC 9728 that a
 * client reads to learn which authorization server to log in with.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(McpProperties.class)
class McpSecurityConfig {

	private static final String MCP_PATH = "/mcp";

	@Bean
	@Order(Ordered.HIGHEST_PRECEDENCE)
	SecurityFilterChain mcpSecurity(HttpSecurity http, McpProperties properties,
			@Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri}") String issuer,
			@Value("${spring.security.oauth2.resourceserver.jwt.jwk-set-uri:}") String jwkSetUri) throws Exception {
		McpAuthentication authentication = new McpAuthentication(properties.scope(), properties.resourceUrl());
		return http
			.securityMatcher(MCP_PATH, MCP_PATH + "/**", McpAuthentication.METADATA_PATH + "/**")
			.authorizeHttpRequests(auth -> auth
				// Anyone may read where to log in; that is the point of the metadata.
				.requestMatchers(McpAuthentication.METADATA_PATH + "/**").permitAll()
				.anyRequest().access(properties.scope().isBlank() ? AuthenticatedAuthorizationManager.authenticated()
					: AuthorityAuthorizationManager.hasAuthority("SCOPE_" + properties.scope().trim())))
			.oauth2ResourceServer(oauth -> oauth
				.jwt(jwt -> jwt.decoder(decoder(issuer, jwkSetUri, properties.audience())))
				.authenticationEntryPoint(authentication)
				.accessDeniedHandler(authentication)
				.protectedResourceMetadata(metadata -> metadata.protectedResourceMetadataCustomizer(builder -> {
					builder.authorizationServer(issuer).resourceName("Plannu").tlsClientCertificateBoundAccessTokens(false);
					if (!properties.scope().isBlank()) {
						builder.scope(properties.scope().trim());
					}
					if (!properties.resourceUrl().isBlank()) {
						builder.resource(properties.resourceUrl().trim());
					}
				})))
			.addFilterAfter(new McpDeniedUsersFilter(properties.deniedEmails()), BearerTokenAuthenticationFilter.class)
			.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.csrf(csrf -> csrf.disable())
			.build();
	}

	/**
	 * The decoder of this endpoint only: same issuer and keys as REST, but the audience of the assistants. It is not a bean on
	 * purpose, so the decoder of the REST API (with its own audience) stays the one Spring Boot builds.
	 */
	private static JwtDecoder decoder(String issuer, String jwkSetUri, String audience) {
		return new SupplierJwtDecoder(() -> {
			NimbusJwtDecoder decoder = jwkSetUri.isBlank() ? NimbusJwtDecoder.withIssuerLocation(issuer).build()
				: NimbusJwtDecoder.withJwkSetUri(jwkSetUri).build();
			OAuth2TokenValidator<Jwt> audiences = new JwtClaimValidator<List<String>>(JwtClaimNames.AUD,
				aud -> aud != null && aud.contains(audience));
			decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer), audiences));
			return decoder;
		});
	}

}
