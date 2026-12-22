package com.yelvo.plannu.ledger.internal.controllers;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * The numbers of "Seus dados" in Configurações: every transaction of the workspace (bill payments included) and the
 * date of the oldest one, without sending the rows.
 */
class TransactionStatsEndpointTests extends LedgerTestBase {

	@Test
	void countsEveryTransactionAndGivesTheOldestDate() throws Exception {
		ApiTestSupport api = user();
		api.call(HttpMethod.GET, "/transactions/stats").andExpect(status().isOk())
			.andExpect(jsonPath("$.count").value(0))
			.andExpect(jsonPath("$.firstDate").doesNotExist());

		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		tx(api, expense(account, "Café", 500, "2026-12-01"));
		tx(api, expense(account, "Pão", 300, "2025-03-09"));
		tx(api, cardExpense(card, "Compra", 1000, "2026-11-20"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 400, "date", "2026-12-10")).andExpect(status().isCreated());

		api.call(HttpMethod.GET, "/transactions/stats").andExpect(status().isOk())
			.andExpect(jsonPath("$.count").value(4))
			.andExpect(jsonPath("$.firstDate").value("2025-03-09"));
	}

	@Test
	void anotherWorkspaceSeesNothingOfIt() throws Exception {
		ApiTestSupport owner = user();
		tx(owner, expense(account(owner, "Private"), "Secret", 1234, "2026-12-10"));

		user().call(HttpMethod.GET, "/transactions/stats").andExpect(jsonPath("$.count").value(0))
			.andExpect(jsonPath("$.firstDate").doesNotExist());
		owner.call(HttpMethod.GET, "/transactions/stats").andExpect(jsonPath("$.count").value(1));
	}

}
