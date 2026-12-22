package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class AttemptLimiterTests {

	private static final Instant START = Instant.parse("2026-12-22T10:00:00Z");

	@Test
	void allowsTheMaximumInTheWindowThenAllowsAgainWhenItHasPassed() {
		AttemptLimiter limiter = new AttemptLimiter(2, Duration.ofMinutes(15));

		assertThat(limiter.tryAcquire("a", START)).isTrue();
		assertThat(limiter.tryAcquire("a", START.plusSeconds(1))).isTrue();
		assertThat(limiter.tryAcquire("a", START.plusSeconds(2))).isFalse();
		assertThat(limiter.tryAcquire("b", START.plusSeconds(2))).isTrue();
		assertThat(limiter.tryAcquire("a", START.plus(Duration.ofMinutes(15)).plusSeconds(1))).isTrue();
	}

	@Test
	void forgetsEverythingRatherThanGrowWithoutLimit() {
		AttemptLimiter limiter = new AttemptLimiter(1, Duration.ofMinutes(15));
		for (int i = 0; i < 50_001; i++) {
			assertThat(limiter.tryAcquire("key-" + i, START)).isTrue();
		}

		assertThat(limiter.tryAcquire("key-50000", START)).isFalse();
		assertThat(limiter.tryAcquire("key-0", START)).isTrue();
	}

}
