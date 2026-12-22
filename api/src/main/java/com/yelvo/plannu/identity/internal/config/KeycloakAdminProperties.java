package com.yelvo.plannu.identity.internal.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The settings of {@code plannu.keycloak.admin.*}: the confidential client whose service account may only manage users
 * (see docs/account-deletion.md). Without a secret the server still starts, and deleting an account answers that it is unavailable.
 *
 * @param baseUrl where Keycloak is, without the realm; empty derives it from the issuer of the tokens
 * @param clientId the client with the service account (plannu-account-admin)
 * @param clientSecret its secret; empty switches account deletion off
 * @param timeout limit of each call to Keycloak
 */
@ConfigurationProperties("plannu.keycloak.admin")
public record KeycloakAdminProperties(String baseUrl, @DefaultValue("plannu-account-admin") String clientId, String clientSecret,
		@DefaultValue("10s") Duration timeout) {


}
