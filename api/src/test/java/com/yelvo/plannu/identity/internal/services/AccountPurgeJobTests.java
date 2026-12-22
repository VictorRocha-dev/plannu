package com.yelvo.plannu.identity.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.identity.internal.account.AccountTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * The clock of the deletion: it runs the service, and a failing database never stops it.
 */
class AccountPurgeJobTests extends AccountTestBase {

	@Autowired
	private AccountPurgeJob job;

	@Test
	void aRunOfTheJobDoesTheWork() throws Exception {
		ApiTestSupport api = person();
		requestDeletion(api);
		dueDate();

		job.run();

		assertThat(keycloak.removed).containsExactly(subjectOf(api));
	}

	@Test
	void aRunWithNothingDueDoesNothing() {
		job.run();

		assertThat(keycloak.removed).isEmpty();
	}

	@Test
	void aFailingRunIsSwallowedSoTheNextOneStillHappens() {
		AccountPurgeService broken = mock(AccountPurgeService.class);
		when(broken.runOnce()).thenThrow(new IllegalStateException("database down"));

		new AccountPurgeJob(broken).run();

		verify(broken).runOnce();
	}

}
