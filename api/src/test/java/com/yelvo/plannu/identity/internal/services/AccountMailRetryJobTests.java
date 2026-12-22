package com.yelvo.plannu.identity.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.yelvo.plannu.identity.internal.config.MailProperties;
import com.yelvo.plannu.identity.internal.entities.AccountMail;
import com.yelvo.plannu.identity.internal.repositories.AccountMailRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.events.IncompleteEventPublications;

class AccountMailRetryJobTests {

	private static final Instant NOW = Instant.parse("2026-12-22T12:00:00Z");

	private final IncompleteEventPublications incomplete = mock(IncompleteEventPublications.class);
	private final AccountMailRepository mails = mock(AccountMailRepository.class);
	private final MailProperties properties = new MailProperties("Plannu <no-reply@plannu.local>", "http://localhost:5175", "", Duration.ofMinutes(5),
		Duration.ofMinutes(5), Duration.ofDays(3));
	private final AccountMailRetryJob job = new AccountMailRetryJob(incomplete, mails, properties, Clock.fixed(NOW, ZoneOffset.UTC));

	@Test
	void aRunDropsWhatIsTooOldAndSendsAgainWhatFailed() {
		when(mails.dropUnsentOlderThan(AccountMail.class.getName(), NOW.minus(Duration.ofDays(3)))).thenReturn(2);

		assertThat(job.runOnce()).isEqualTo(2);

		verify(incomplete).resubmitIncompletePublicationsOlderThan(Duration.ofMinutes(5));
	}

	@Test
	void theScheduledRunDoesTheSameAndNeverThrows() {
		job.run();

		verify(incomplete).resubmitIncompletePublicationsOlderThan(Duration.ofMinutes(5));
	}

	@Test
	void aDatabaseThatIsDownDoesNotStopTheNextRun() {
		when(mails.dropUnsentOlderThan(anyString(), any())).thenThrow(new IllegalStateException("database down"));

		assertThatCode(job::run).doesNotThrowAnyException();
	}

}
