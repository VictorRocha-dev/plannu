package com.yelvo.plannu.preferences.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class PreferenceToolsTests extends McpTestBase {

	@Test
	void preferencesAndOnboardingAreReadAndChangedIndependently() throws Exception {
		McpUser user = newUser();
		JsonNode start = user.call("preferences_get");
		assertThat(start.path("preferences").path("transactionsOrder").asText()).isEqualTo("DESC");
		assertThat(start.path("onboarding").asText()).isEqualTo("PENDING");

		JsonNode order = user.call("preferences_save", Map.of("transactionsOrder", "ASC"));
		assertThat(order.path("preferences").path("transactionsOrder").asText()).isEqualTo("ASC");
		assertThat(order.path("preferences").path("dailyBalance").asBoolean()).isFalse();
		JsonNode both = user.call("preferences_save", Map.of("dailyBalance", true, "onboarding", "DONE"));
		assertThat(both.path("preferences").path("transactionsOrder").asText()).isEqualTo("ASC");
		assertThat(both.path("preferences").path("dailyBalance").asBoolean()).isTrue();
		assertThat(both.path("onboarding").asText()).isEqualTo("DONE");
		assertThat(user.call("preferences_get").path("onboarding").asText()).isEqualTo("DONE");
		assertThat(user.call("preferences_save").path("onboarding").asText()).isEqualTo("DONE");
	}

}
