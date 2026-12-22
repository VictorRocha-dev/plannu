package com.yelvo.plannu.identity.internal.services;

import com.yelvo.plannu.identity.internal.config.MailProperties;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import com.yelvo.plannu.identity.internal.repositories.AccountMailRepository;
import java.time.Clock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.modulith.events.IncompleteEventPublications;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Sends again the account e-mails that did not go (the mail server was down, the server stopped in the middle) and drops the ones that
 * never did after {@code plannu.mail.give-up-after}. Several instances may run it at once: the claim in {@link AccountMailListener}
 * lets only one send each e-mail.
 */
@Component
public class AccountMailRetryJob {

	private static final Logger log = LoggerFactory.getLogger(AccountMailRetryJob.class);

	private final IncompleteEventPublications incomplete;
	private final AccountMailRepository mails;
	private final MailProperties properties;
	private final Clock clock;

	AccountMailRetryJob(IncompleteEventPublications incomplete, AccountMailRepository mails, MailProperties properties, Clock clock) {
		this.incomplete = incomplete;
		this.mails = mails;
		this.properties = properties;
		this.clock = clock;
	}

	@Scheduled(fixedDelayString = "${plannu.mail.retry-interval:PT5M}", initialDelayString = "${plannu.mail.retry-interval:PT5M}")
	public void run() {
		try {
			runOnce();
		}
		catch (RuntimeException e) {
			log.warn("Account e-mail retry run failed ({})", e.getClass().getSimpleName());
		}
	}

	/** One run: drop what is too old, send again what is old enough to be a failure rather than in flight. */
	public int runOnce() {
		int dropped = mails.dropUnsentOlderThan(AccountMail.class.getName(), clock.instant().minus(properties.giveUpAfter()));
		if (dropped > 0) {
			log.warn("{} account e-mail(s) dropped after {}", dropped, properties.giveUpAfter());
		}
		incomplete.resubmitIncompletePublicationsOlderThan(properties.retryAfter());
		return dropped;
	}

}
