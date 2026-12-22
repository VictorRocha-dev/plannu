package com.yelvo.plannu.demo.internal.services;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.Test;

/**
 * The daily job around the refresh: it runs at night, and a failed night leaves the account as it was instead of failing the server.
 */
class DemoRefreshJobTests {

	private final DemoAccountService account = mock(DemoAccountService.class);
	private final DemoRefreshJob job = new DemoRefreshJob(account);

	@Test
	void theNightlyRunRefreshesTheAccount() {
		job.nightly();

		verify(account).refresh();
	}

	@Test
	void aFailedRefreshIsLoggedAndNeverThrown() {
		doThrow(new IllegalStateException("database down")).when(account).refresh();

		assertThatCode(job::nightly).doesNotThrowAnyException();
		assertThatCode(job::run).doesNotThrowAnyException();
		verify(account, times(2)).refresh();
	}

	@Test
	void theStartRunsOnAThreadOfItsOwnAndCanBeWaitedFor() throws Exception {
		job.awaitStart();
		job.onStart();
		job.awaitStart();

		verify(account).refresh();
	}

}
