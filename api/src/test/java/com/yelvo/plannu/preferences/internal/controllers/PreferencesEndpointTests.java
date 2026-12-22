package com.yelvo.plannu.preferences.internal.controllers;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * Port of web/test/preferences.test.ts for the display preferences (the daily balances are in the transactions tests).
 */
class PreferencesEndpointTests extends LedgerTestBase {

	@Test
	void startsWithNewestFirstAndNoDailyBalance() throws Exception {
		user().call(HttpMethod.GET, "/preferences").andExpect(status().isOk())
			.andExpect(jsonPath("$.transactionsOrder").value("DESC")).andExpect(jsonPath("$.dailyBalance").value(false));
	}

	@Test
	void savesAndReplacesBothFields() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "ASC", "dailyBalance", true)).andExpect(status().isOk())
			.andExpect(jsonPath("$.transactionsOrder").value("ASC")).andExpect(jsonPath("$.dailyBalance").value(true));
		api.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("ASC"));
		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "DESC", "dailyBalance", false)).andExpect(status().isOk())
			.andExpect(jsonPath("$.transactionsOrder").value("DESC")).andExpect(jsonPath("$.dailyBalance").value(false));
	}

	@Test
	void rejectsInvalidValues() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "SIDEWAYS", "dailyBalance", true)).andExpect(status().isBadRequest());
		api.call(HttpMethod.PUT, "/preferences", "{\"dailyBalance\": true}").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("transactionsOrder")).andExpect(jsonPath("$.errors[0].message").value("Ordenação inválida."));
		api.call(HttpMethod.PUT, "/preferences", "{\"transactionsOrder\": \"ASC\"}").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("dailyBalance"));
		api.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("DESC"));
	}

	@Test
	void eachWorkspaceHasItsOwnPreferences() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		owner.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "ASC", "dailyBalance", true)).andExpect(status().isOk());

		stranger.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("DESC")).andExpect(jsonPath("$.dailyBalance").value(false));
		stranger.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "DESC", "dailyBalance", false)).andExpect(status().isOk());

		owner.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("ASC")).andExpect(jsonPath("$.dailyBalance").value(true));
	}

	@Test
	void theGuideStartsPendingAndKeepsItsOwnState() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/preferences/onboarding").andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING"));
		api.call(HttpMethod.PUT, "/preferences/onboarding", Map.of("status", "DISMISSED")).andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("DISMISSED"));
		api.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("DESC")).andExpect(jsonPath("$.dailyBalance").value(false));
		api.call(HttpMethod.PUT, "/preferences", Map.of("transactionsOrder", "ASC", "dailyBalance", true)).andExpect(status().isOk());
		api.call(HttpMethod.GET, "/preferences/onboarding").andExpect(jsonPath("$.status").value("DISMISSED"));
		api.call(HttpMethod.PUT, "/preferences/onboarding", Map.of("status", "DONE")).andExpect(status().isOk());
		api.call(HttpMethod.GET, "/preferences").andExpect(jsonPath("$.transactionsOrder").value("ASC")).andExpect(jsonPath("$.dailyBalance").value(true));
		api.call(HttpMethod.GET, "/preferences/onboarding").andExpect(jsonPath("$.status").value("DONE"));
	}

	@Test
	void theGuideRejectsAnUnknownStateAndIsPerWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();

		owner.call(HttpMethod.PUT, "/preferences/onboarding", Map.of("status", "SOMEDAY")).andExpect(status().isBadRequest());
		owner.call(HttpMethod.PUT, "/preferences/onboarding", "{}").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors[0].field").value("status"));
		owner.call(HttpMethod.PUT, "/preferences/onboarding", Map.of("status", "DONE")).andExpect(status().isOk());

		stranger.call(HttpMethod.GET, "/preferences/onboarding").andExpect(jsonPath("$.status").value("PENDING"));
	}

}
