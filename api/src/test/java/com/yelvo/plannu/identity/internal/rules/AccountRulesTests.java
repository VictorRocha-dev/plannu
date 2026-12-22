package com.yelvo.plannu.identity.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.identity.AccountState;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class AccountRulesTests {

	@Test
	void acceptingIsRequiredWhenNothingWasAcceptedOrTheVersionIsOlder() {
		assertThat(TermsRules.acceptanceRequired(null, "2026-12-22")).isTrue();
		assertThat(TermsRules.acceptanceRequired("  ", "2026-12-22")).isTrue();
		assertThat(TermsRules.acceptanceRequired("2026-06-01", "2026-12-22")).isTrue();
		assertThat(TermsRules.acceptanceRequired("2026-12-22", "2026-12-23-preliminar")).isTrue();
	}

	@Test
	void acceptingIsNotRequiredForTheSameOrANewerVersion() {
		assertThat(TermsRules.acceptanceRequired("2026-12-22", "2026-12-22")).isFalse();
		assertThat(TermsRules.acceptanceRequired("2027-01-01", "2026-12-22")).isFalse();
	}

	@Test
	void aNameLosesExtraSpacesAndBreaks() {
		assertThat(PersonName.normalize("  Ana \n  Maria\tSilva ")).contains("Ana Maria Silva");
		assertThat(PersonName.normalize("José")).contains("José");
	}

	@Test
	void aNameWithNothingInItIsEmpty() {
		assertThat(PersonName.normalize(null)).isEmpty();
		assertThat(PersonName.normalize("")).isEmpty();
		assertThat(PersonName.normalize(" \n\t ")).isEmpty();
	}

	@Test
	void theStateFollowsTheTwoDeletionDates() {
		Instant date = Instant.parse("2026-12-21T15:00:00Z");

		assertThat(DeletionRules.stateOf(null, null)).isEqualTo(AccountState.ACTIVE);
		assertThat(DeletionRules.stateOf(date, null)).isEqualTo(AccountState.DELETION_SCHEDULED);
		assertThat(DeletionRules.stateOf(date, date)).isEqualTo(AccountState.DELETING);
	}

	@Test
	void theWaitAfterAFailureDoublesUpToTheLimit() {
		Duration base = Duration.ofMinutes(5);
		Duration max = Duration.ofHours(6);

		assertThat(DeletionRules.retryDelay(1, base, max)).isEqualTo(Duration.ofMinutes(5));
		assertThat(DeletionRules.retryDelay(2, base, max)).isEqualTo(Duration.ofMinutes(10));
		assertThat(DeletionRules.retryDelay(3, base, max)).isEqualTo(Duration.ofMinutes(20));
		assertThat(DeletionRules.retryDelay(7, base, max)).isEqualTo(Duration.ofMinutes(320));
		assertThat(DeletionRules.retryDelay(8, base, max)).isEqualTo(Duration.ofHours(6));
		assertThat(DeletionRules.retryDelay(500, base, max)).isEqualTo(Duration.ofHours(6));
		assertThat(DeletionRules.retryDelay(0, base, max)).isEqualTo(base);
	}

}
