package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.internal.config.MailProperties;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import com.yelvo.plannu.identity.internal.mail.AccountMailTemplates;
import com.yelvo.plannu.identity.internal.mail.AccountMailer;
import com.yelvo.plannu.identity.internal.repositories.AccountMailRepository;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sends the account e-mails after the transaction that asked for them has committed. Spring Modulith keeps each event in its
 * registry until this listener finishes, so a crash or a refusal of the mail server never loses one: it is sent again by
 * {@link AccountMailRetryJob}. The claim (a committed row with the id of the event) is made before the server is called and is
 * given back if the server refuses, so a crash, a retry or a second instance never sends the same e-mail twice. The price of that:
 * a crash between the claim and the end of the call loses that one e-mail, which is better than sending it twice.
 * What a failure says in the log never has the address.
 */
@Component
public class AccountMailListener {

	private static final Logger log = LoggerFactory.getLogger(AccountMailListener.class);

	private final AccountMailer mailer;
	private final AccountMailRepository sent;
	private final MailProperties properties;
	private final TransactionTemplate own;
	private final Clock clock;

	AccountMailListener(AccountMailer mailer, AccountMailRepository sent, MailProperties properties, PlatformTransactionManager txManager,
			Clock clock) {
		this.mailer = mailer;
		this.sent = sent;
		this.properties = properties;
		this.own = new TransactionTemplate(txManager);
		this.own.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
		this.clock = clock;
	}

	@ApplicationModuleListener
	void on(AccountMail mail) {
		if (!mailer.enabled()) {
			log.info("Account e-mail {} ({}) not sent: no mail server is configured", mail.id(), mail.kind());
			return;
		}
		if (!Boolean.TRUE.equals(own.execute(status -> sent.claim(mail.id(), mail.kind().name(), clock.instant())))) {
			log.info("Account e-mail {} ({}) already taken, nothing to do", mail.id(), mail.kind());
			return;
		}
		try {
			mailer.send(mail.email(), AccountMailTemplates.render(mail, properties.appUrl(), properties.logoUrl()));
			log.info("Account e-mail {} ({}) sent", mail.id(), mail.kind());
		}
		catch (RuntimeException e) {
			own.executeWithoutResult(status -> sent.release(mail.id()));
			log.warn("Account e-mail {} ({}) not sent, it will be tried again ({})", mail.id(), mail.kind(), e.getClass().getSimpleName());
			throw e;
		}
	}

}
