package com.yelvo.plannu.ledger.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The dailyBalances cases of web/test/preferences.test.ts: the balance at the end of each day, like the Saldo Geral.
 */
class DailyBalanceEndpointTests extends LedgerTestBase {

	private List<Long> balances(ApiTestSupport api, String start, String end) throws Exception {
		JsonNode rows = json.readTree(api.call(HttpMethod.GET, "/transactions/daily-balances?start=" + start + "&end=" + end)
			.andReturn().getResponse().getContentAsString());
		List<Long> out = new ArrayList<>();
		rows.forEach(r -> out.add(r.get("balanceCents").asLong()));
		return out;
	}

	@Test
	void givesTheBalanceAtTheEndOfEachDayOfThePeriodCountingOnlyPaidRows() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		tx(api, income(account, "Salário", 100000, "2026-11-30"));
		tx(api, expense(account, "Mercado", 3000, "2026-12-02"));
		Map<String, Object> unpaid = expense(account, "Conta", 50000, "2026-12-03");
		unpaid.put("paid", false);
		tx(api, unpaid);
		tx(api, income(account, "Extra", 1000, "2026-12-04"));

		assertThat(balances(api, "2026-12-01", "2026-12-05")).containsExactly(100000L, 97000L, 97000L, 98000L, 98000L);
		api.call(HttpMethod.GET, "/transactions/daily-balances?start=2026-12-01&end=2026-12-01").andExpect(jsonPath("$[0].date").value("2026-12-01"));
	}

	@Test
	void leavesOutAccountsOutsideTheTotalAndCountsCardPurchasesWhenTheBillIsPaid() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Corrente");
		String hidden = api.create("/accounts", Map.of("name", "Fora", "includeInTotal", false));
		String card = card(api, 4, 10, 500000);
		tx(api, income(account, "Salário", 100000, "2026-11-30"));
		tx(api, income(hidden, "Fora", 999900, "2026-11-30"));
		tx(api, cardExpense(card, "Compra", 20000, "2026-12-01"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 20000, "date", "2026-12-03")).andExpect(status().isCreated());

		assertThat(balances(api, "2026-12-01", "2026-12-04")).containsExactly(100000L, 100000L, 80000L, 80000L);
	}

	@Test
	void limitsThePeriodToOneYearAndRefusesAnInvertedOne() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/transactions/daily-balances?start=2026-01-01&end=2027-01-01").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/transactions/daily-balances?start=2026-01-01&end=2027-01-03").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/transactions/daily-balances?start=2026-12-02&end=2026-12-01").andExpect(status().isBadRequest());
	}

	@Test
	void anotherWorkspaceSeesOnlyItsOwnMoney() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		tx(owner, income(account(owner, "Corrente"), "Salário", 100000, "2026-11-30"));

		assertThat(balances(stranger, "2026-12-01", "2026-12-02")).containsExactly(0L, 0L);
		assertThat(balances(owner, "2026-12-01", "2026-12-02")).containsExactly(100000L, 100000L);
	}

}
