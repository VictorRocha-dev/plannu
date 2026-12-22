package com.yelvo.plannu.identity.internal.mail;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.identity.internal.entities.AccountMail;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * The real thing: a real SMTP server (Mailpit, the one of docker-compose) receives the e-mail and its API shows what arrived.
 */
class SmtpAccountMailerMailpitTests {

	private static GenericContainer<?> mailpit;

	@BeforeAll
	static void start() {
		mailpit = new GenericContainer<>(DockerImageName.parse("axllent/mailpit:v1.29")).withExposedPorts(1025, 8025)
			.waitingFor(Wait.forHttp("/livez").forPort(8025));
		mailpit.start();
	}

	@AfterAll
	static void stop() {
		mailpit.stop();
	}

	@Test
	void theEmailArrivesWithBothBodiesAccentsAndTheSenderIntact() throws Exception {
		JavaMailSenderImpl sender = new JavaMailSenderImpl();
		sender.setHost(mailpit.getHost());
		sender.setPort(mailpit.getMappedPort(1025));
		SmtpAccountMailer mailer = new SmtpAccountMailer(sender, "Plannu <no-reply@plannu.local>");
		AccountMail mail = AccountMail.deletionScheduled("joao@example.com", "João", Instant.parse("2026-12-29T15:00:00Z"));

		mailer.send(mail.email(), AccountMailTemplates.render(mail, "http://localhost:5175", ""));

		HttpResponse<String> list = get("/api/v1/messages");
		assertThat(list.body()).contains("\"Subject\":\"Sua conta do Plannu será excluída em 29 de dezembro de 2026\"").contains("joao@example.com")
			.contains("no-reply@plannu.local");
		String id = list.body().replaceAll("(?s).*\"ID\":\"([^\"]+)\".*", "$1");
		HttpResponse<String> full = get("/api/v1/message/" + id);
		assertThat(full.body()).contains("Olá, João.").contains("Voltar atrás").contains("29 de dezembro de 2026");
		assertThat(full.body()).contains("\"HTML\"").contains("\"Text\"");
	}

	private static HttpResponse<String> get(String path) throws Exception {
		return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025) + path)).build(),
			HttpResponse.BodyHandlers.ofString());
	}

}
