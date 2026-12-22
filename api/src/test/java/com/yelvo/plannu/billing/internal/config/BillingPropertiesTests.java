package com.yelvo.plannu.billing.internal.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The webhook is a public route and its token is the only protection: a short one stops the server from starting.
 */
class BillingPropertiesTests {

	private static BillingProperties with(boolean enabled, String token) {
		return new BillingProperties(enabled, List.of(), Duration.ofSeconds(30), 1990, 0, Duration.ofSeconds(5),
			new BillingProperties.Asaas("sandbox", null, "key", token, Duration.ofSeconds(10), Duration.ofSeconds(60)),
			new BillingProperties.Limits(5, 20, 300, 10));
	}

	@Test
	void aShortTokenIsRefusedAtStartup() {
		assertThatThrownBy(() -> with(true, "short-token")).isInstanceOf(IllegalArgumentException.class)
			.hasMessageContaining("at least 32");
		assertThatThrownBy(() -> with(true, "x".repeat(31))).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void aLongTokenAnEmptyOneOrABillingThatIsOffAreAccepted() {
		assertThatCode(() -> with(true, "x".repeat(32))).doesNotThrowAnyException();
		assertThatCode(() -> with(true, "")).doesNotThrowAnyException();
		assertThatCode(() -> with(true, null)).doesNotThrowAnyException();
		assertThatCode(() -> with(false, "short")).doesNotThrowAnyException();
		assertThat(with(true, null).isCourtesy("a@b.c")).isFalse();
	}

}
