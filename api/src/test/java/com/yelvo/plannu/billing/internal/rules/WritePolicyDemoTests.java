package com.yelvo.plannu.billing.internal.rules;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/**
 * What the demo is refused, with no allow list: every write, the downloads of the data and the admin panel.
 */
class WritePolicyDemoTests {

	@Test
	void everyWriteIsRefusedEvenTheOnesAReadOnlySubscriptionKeepsOpen() {
		for (String key : WritePolicy.ALLOWED) {
			String[] parts = key.split(" ");
			assertThat(WritePolicy.refusedToDemo(parts[0], parts[1])).as(key).isTrue();
		}
		assertThat(WritePolicy.refusedToDemo("POST", "/accounts")).isTrue();
		assertThat(WritePolicy.refusedToDemo("put", "/preferences")).isTrue();
		assertThat(WritePolicy.refusedToDemo("DELETE", null)).isTrue();
		assertThat(WritePolicy.refusedToDemo("PATCH", "/transactions/{id}")).isTrue();
	}

	@Test
	void readsAreOpenExceptTheDownloadsAndTheAdminPanel() {
		assertThat(WritePolicy.refusedToDemo("GET", "/accounts")).isFalse();
		assertThat(WritePolicy.refusedToDemo("HEAD", "/accounts")).isFalse();
		assertThat(WritePolicy.refusedToDemo("OPTIONS", null)).isFalse();
		assertThat(WritePolicy.refusedToDemo("GET", null)).isFalse();
		assertThat(WritePolicy.refusedToDemo("GET", "/exports-are-not-here")).isFalse();
		assertThat(WritePolicy.refusedToDemo("GET", "/export")).isTrue();
		assertThat(WritePolicy.refusedToDemo("GET", "/export/data")).isTrue();
		assertThat(WritePolicy.refusedToDemo("GET", "/admin")).isTrue();
		assertThat(WritePolicy.refusedToDemo("GET", "/admin/users")).isTrue();
	}

}
