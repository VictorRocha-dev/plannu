package com.yelvo.plannu.identity.internal.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.yelvo.plannu.identity.internal.entities.AccountMail;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.time.Instant;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

class AccountMailTemplatesTests {

	private static final String APP = "https://app.plannu.example";

	private static RenderedMail render(AccountMail mail, String logo) {
		return AccountMailTemplates.render(mail, APP, logo);
	}

	@Test
	void everyKindHasItsOwnWordsAndTheButtonLeadsToTheApp() {
		Instant day = Instant.parse("2026-12-29T15:00:00Z");
		for (AccountMail mail : new AccountMail[] { AccountMail.welcome("a@x.com", "Ana Souza"), AccountMail.deletionScheduled("a@x.com", "Ana Souza", day),
				AccountMail.restored("a@x.com", "Ana Souza"), AccountMail.deleted("a@x.com", "Ana Souza") }) {
			RenderedMail rendered = render(mail, "");
			assertThat(rendered.subject()).isNotBlank().doesNotContain("Ana").doesNotContain("a@x.com");
			assertThat(rendered.html()).startsWith("<!DOCTYPE html>").contains("lang=\"pt-BR\"").contains("href=\"" + APP + "\"").contains("Olá, Ana.");
			assertThat(rendered.text()).contains("Olá, Ana.").contains(APP).contains("Plannu, um produto Yelvo");
		}
	}

	@Test
	void theScheduledMailNamesTheDayInBrasiliaTimeAndHowToGoBackAndToTakeTheData() {
		// 02:30 UTC on the 30th is still the 29th in Brasília.
		RenderedMail mail = render(AccountMail.deletionScheduled("a@x.com", "Ana", Instant.parse("2026-12-30T02:30:00Z")), "");

		assertThat(mail.subject()).isEqualTo("Sua conta do Plannu será excluída em 29 de dezembro de 2026");
		assertThat(mail.text()).contains("Voltar atrás").contains("baixa uma cópia").contains("registros de cobrança");
	}

	@Test
	void noMoneyNoPlanNoTrackingAndNoImageWithoutALogo() {
		for (AccountMail mail : new AccountMail[] { AccountMail.welcome("a@x.com", "Ana"), AccountMail.deletionScheduled("a@x.com", "Ana", Instant.now()),
				AccountMail.restored("a@x.com", "Ana"), AccountMail.deleted("a@x.com", "Ana") }) {
			RenderedMail rendered = render(mail, "");
			assertThat(rendered.html() + rendered.text()).doesNotContain("R$").doesNotContain("<img").doesNotContain("pixel").doesNotContain("utm_")
				.doesNotContainPattern("\\d+[.,]\\d{2}");
		}
	}

	@Test
	void aConfiguredLogoIsTheOnlyImage() {
		RenderedMail mail = render(AccountMail.welcome("a@x.com", "Ana"), "https://auth.plannu.example/img/plannu-logo.png");

		assertThat(mail.html()).contains("<img src=\"https://auth.plannu.example/img/plannu-logo.png\"");
		assertThat(mail.html().split("<img", -1)).hasSize(2);
	}

	@Test
	void aNameThatIsHtmlIsEscapedAndOnlyTheFirstWordIsUsed() {
		RenderedMail mail = render(AccountMail.welcome("a@x.com", "<script>alert(1)</script> Silva"), "");

		assertThat(mail.html()).doesNotContain("<script>").contains("&lt;script&gt;");
		assertThat(mail.html()).doesNotContain("Silva");
	}

	@Test
	void withoutANameItSaysOlaOnly() {
		assertThat(render(AccountMail.restored("a@x.com", null), "").text()).contains("Olá,\n");
		assertThat(render(AccountMail.restored("a@x.com", "   "), "").text()).contains("Olá,\n");
	}

	@Test
	void theSmtpMailerBuildsAMultipartMessageToTheAddress() throws Exception {
		JavaMailSender sender = mock(JavaMailSender.class);
		when(sender.createMimeMessage()).thenReturn(new MimeMessage((Session) null));

		new SmtpAccountMailer(sender, "Plannu <no-reply@plannu.local>").send("ana@example.com",
			render(AccountMail.welcome("ana@example.com", "Ana"), ""));

		ArgumentCaptor<MimeMessage> sent = ArgumentCaptor.forClass(MimeMessage.class);
		verify(sender).send(sent.capture());
		assertThat(sent.getValue().getSubject()).isEqualTo("Bem-vindo ao Plannu");
		assertThat(Arrays.toString(sent.getValue().getAllRecipients())).isEqualTo("[ana@example.com]");
		assertThat(sent.getValue().getContent()).isNotNull();
		assertThat(new SmtpAccountMailer(sender, "x").enabled()).isTrue();
	}

	@Test
	void aRefusalByTheServerSaysItsKindAndNeverTheAddress() {
		JavaMailSender sender = mock(JavaMailSender.class);
		when(sender.createMimeMessage()).thenReturn(new MimeMessage((Session) null));
		org.mockito.Mockito.doThrow(new MailSendException("550 rejected ana@example.com")).when(sender).send(any(MimeMessage.class));

		assertThatThrownBy(() -> new SmtpAccountMailer(sender, "Plannu <no-reply@plannu.local>").send("ana@example.com",
			render(AccountMail.welcome("ana@example.com", "Ana"), "")))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("MailSendException").hasMessageNotContaining("ana@example.com");
	}

	@Test
	void theDisabledMailerSaysSoAndRefusesToSend() {
		DisabledAccountMailer mailer = new DisabledAccountMailer();

		assertThat(mailer.enabled()).isFalse();
		assertThatThrownBy(() -> mailer.send("a@x.com", render(AccountMail.welcome("a@x.com", "A"), ""))).isInstanceOf(IllegalStateException.class);
	}

}
