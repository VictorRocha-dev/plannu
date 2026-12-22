package com.yelvo.plannu.identity.internal.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import com.yelvo.plannu.identity.internal.mail.AccountMailer;
import com.yelvo.plannu.identity.internal.mail.DisabledAccountMailer;
import com.yelvo.plannu.identity.internal.mail.SmtpAccountMailer;
import com.yelvo.plannu.identity.internal.providers.IdentityRemover;
import java.time.Clock;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import tools.jackson.databind.json.JsonMapper;

class AccountConfigTests {

	private final AccountConfig config = new AccountConfig();
	private final MailProperties mail = new MailProperties("Plannu <no-reply@plannu.local>", "http://localhost:5175", "", Duration.ofMinutes(5),
		Duration.ofMinutes(5), Duration.ofDays(3));

	@SuppressWarnings("unchecked")
	private static ObjectProvider<JavaMailSender> provider(JavaMailSender sender) {
		ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
		org.mockito.Mockito.when(provider.getIfAvailable()).thenReturn(sender);
		return provider;
	}

	@Test
	void withoutAMailServerNoEmailIsSentAndNothingFails() {
		AccountMailer mailer = config.accountMailer(provider(null), mail);

		assertThat(mailer).isInstanceOf(DisabledAccountMailer.class);
		assertThat(mailer.enabled()).isFalse();
	}

	@Test
	void withAMailServerTheEmailGoesThroughIt() {
		assertThat(config.accountMailer(provider(mock(JavaMailSender.class)), mail)).isInstanceOf(SmtpAccountMailer.class);
	}

	@Test
	void theKeycloakClientIsConfiguredOnlyWithASecretAndTakesItsAddressFromTheIssuerUnlessSet() {
		String issuer = "https://auth.plannu.app/realms/plannu";
		IdentityRemover derived = config.keycloakIdentityRemover(JsonMapper.builder().build(), Clock.systemUTC(),
			new KeycloakAdminProperties("", "plannu-account-admin", "secret", Duration.ofSeconds(5)), issuer);
		IdentityRemover explicit = config.keycloakIdentityRemover(JsonMapper.builder().build(), Clock.systemUTC(),
			new KeycloakAdminProperties(" http://keycloak:8180 ", "plannu-account-admin", "", Duration.ofSeconds(5)), issuer);

		assertThat(derived.configured()).isTrue();
		assertThat(explicit.configured()).isFalse();
	}

}
