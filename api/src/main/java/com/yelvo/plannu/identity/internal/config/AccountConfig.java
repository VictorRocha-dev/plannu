package com.yelvo.plannu.identity.internal.config;

import com.yelvo.plannu.identity.internal.mail.AccountMailer;
import com.yelvo.plannu.identity.internal.mail.DisabledAccountMailer;
import com.yelvo.plannu.identity.internal.mail.SmtpAccountMailer;
import com.yelvo.plannu.identity.internal.providers.IdentityRemover;
import com.yelvo.plannu.identity.internal.providers.KeycloakIdentityRemover;
import java.time.Clock;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import tools.jackson.databind.ObjectMapper;

/**
 * The account lifecycle: its settings, the job that deletes what is due ({@code @EnableScheduling}) and the Keycloak client.
 * Without a client secret the client still exists and deleting an account is refused as unavailable.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@EnableAsync
@EnableConfigurationProperties({ AccountProperties.class, KeycloakAdminProperties.class, MailProperties.class })
class AccountConfig {

	@Bean
	@ConditionalOnMissingBean(IdentityRemover.class)
	IdentityRemover keycloakIdentityRemover(ObjectMapper json, Clock clock, KeycloakAdminProperties properties,
			@Value("${spring.security.oauth2.resourceserver.jwt.issuer-uri}") String issuer) {
		String[] where = KeycloakIdentityRemover.splitIssuer(issuer);
		String base = properties.baseUrl() == null || properties.baseUrl().isBlank() ? where[0] : properties.baseUrl().trim();
		return new KeycloakIdentityRemover(json, clock, base, where[1], properties.clientId(), properties.clientSecret(),
			properties.timeout());
	}

	/** Real SMTP when {@code spring.mail.host} is set (Mailpit locally); otherwise the e-mails are skipped, never failed. */
	@Bean
	@ConditionalOnMissingBean(AccountMailer.class)
	AccountMailer accountMailer(ObjectProvider<JavaMailSender> sender, MailProperties properties) {
		JavaMailSender available = sender.getIfAvailable();
		return available == null ? new DisabledAccountMailer() : new SmtpAccountMailer(available, properties.from());
	}

}
