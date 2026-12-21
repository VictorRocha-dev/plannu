package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The "cash flow" block of web/test/reports.test.ts.
 */
class CashFlowEndpointTests extends ReportsTestBase {

	private ReportsFixture f;
	private ApiTestSupport api;

	@BeforeEach
	void arrange() throws Exception {
		f = new ReportsFixture(user());
		api = f.api;
	}

	private JsonNode flow(String query) throws Exception {
		return json(api, "/reports/cash-flow?month=2026-12&period=WEEKLY" + query);
	}

	private static String row(JsonNode row) {
		return row.get("incomeCents").asLong() + "," + row.get("expenseCents").asLong() + "," + row.get("resultCents").asLong()
			+ "," + row.get("balanceCents").asLong();
	}

	@Test
	void leavesCardPurchasesAndTransfersOutAndStartsFromTheBalanceBeforeTheMonth() throws Exception {
		tx(api, in(income(f.checking, "Before", 5000, "2026-11-29"), f.sales));
		tx(api, in(expense(f.checking, "Before", 300, "2026-11-30"), f.car));
		tx(api, in(income(f.savings, "Sale", 1000, "2026-12-02"), f.sales));
		Map<String, Object> transfer = new HashMap<>(expense(f.checking, "Move", 700, "2026-12-02"));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", f.savings);
		tx(api, transfer);
		tx(api, in(cardExpense(f.card, "Card", 400, "2026-12-01"), f.car));
		api.call(HttpMethod.POST, "/cards/" + f.card + "/invoices/2026-12/payments",
			Map.of("accountId", f.checking, "amountCents", 400, "date", "2026-12-08")).andExpect(status().isCreated());

		JsonNode all = flow("");
		assertThat(all).hasSize(5);
		assertThat(all.get(0).get("label").asText()).isEqualTo("30 Nov à 06 Dez");
		assertThat(row(all.get(0))).isEqualTo("1000,0,1000,5700");
		assertThat(row(all.get(1))).isEqualTo("0,-400,-400,5300");
		assertThat(row(all.get(2))).isEqualTo("0,0,0,5300");

		assertThat(row(flow("&accountId=" + f.checking).get(0))).isEqualTo("0,-700,-700,4000");
		assertThat(row(flow("&accountId=" + f.savings).get(0))).isEqualTo("1700,0,1700,1700");
	}

	@Test
	void countsPendingItemsAndOpenInvoicesOnlyWhenAsked() throws Exception {
		tx(api, unpaid(in(expense(f.checking, "Pending", 200, "2026-12-20"), f.car)));
		tx(api, in(cardExpense(f.card, "Card", 400, "2026-12-01"), f.car));
		assertThat(flow("").get(4).get("balanceCents").asLong()).isZero();
		assertThat(flow("&includeUnpaid=true").get(4).get("balanceCents").asLong()).isEqualTo(-600);
		// The invoice is paid from the checking account: the savings account owes nothing.
		assertThat(flow("&includeUnpaid=true&accountId=" + f.savings).get(4).get("balanceCents").asLong()).isZero();
		JsonNode checking = flow("&includeUnpaid=true&accountId=" + f.checking);
		assertThat(checking.get(1).get("expenseCents").asLong()).isEqualTo(-400);
		assertThat(checking.get(4).get("balanceCents").asLong()).isEqualTo(-600);
	}

	@Test
	void takesOpenInvoicesOfEarlierMonthsIntoTheOpeningBalance() throws Exception {
		tx(api, in(cardExpense(f.card, "Old", 250, "2026-10-01"), f.car));
		assertThat(flow("").get(0).get("balanceCents").asLong()).isZero();
		JsonNode first = flow("&includeUnpaid=true").get(0);
		assertThat(first.get("expenseCents").asLong()).isZero();
		assertThat(first.get("balanceCents").asLong()).isEqualTo(-250);
	}

	@Test
	void letsBalanceAdjustmentsChangeOnlyTheBalance() throws Exception {
		tx(api, in(expense(f.checking, "Spend", 100, "2026-12-01"), f.car));
		balanceOf(api, f.checking, -171, "2026-12-01");
		for (String account : new String[] {"", "&accountId=" + f.checking}) {
			JsonNode first = flow(account).get(0);
			assertThat(row(first)).isEqualTo("0,-100,-100,-171");
		}
	}

	@Test
	void sumsTheWholeMonthInOneRowInTheCumulativeView() throws Exception {
		tx(api, income(f.checking, "Opening", 10, "2026-11-30"));
		tx(api, income(f.checking, "In", 100, "2026-12-01"));
		tx(api, expense(f.checking, "Out", 30, "2026-12-31"));
		JsonNode rows = json(api, "/reports/cash-flow?month=2026-12&period=CUMULATIVE");
		assertThat(rows).hasSize(1);
		assertThat(rows.get(0).get("key").asText()).isEqualTo("2026-12");
		assertThat(rows.get(0).get("label").asText()).isEqualTo("Dez de 2026");
		assertThat(row(rows.get(0))).isEqualTo("100,-30,70,80");
	}

	@Test
	void showsTheTwelveMonthsEndingInTheMonthAndTheDays() throws Exception {
		tx(api, income(f.checking, "In", 100, "2026-03-15"));
		JsonNode months = json(api, "/reports/cash-flow?month=2026-12&period=MONTHLY");
		assertThat(months).hasSize(12);
		assertThat(months.get(0).get("label").asText()).isEqualTo("Janeiro 2026");
		assertThat(months.get(11).get("label").asText()).isEqualTo("Dezembro 2026");
		assertThat(row(months.get(2))).isEqualTo("100,0,100,100");
		assertThat(months.get(11).get("balanceCents").asLong()).isEqualTo(100);
		assertThat(json(api, "/reports/cash-flow?month=2028-02&period=DAILY")).hasSize(29);
	}

	@Test
	void anAccountOfAnotherWorkspaceIsNotFound() throws Exception {
		get(api, "/reports/cash-flow?accountId=" + UUID.randomUUID()).andExpect(status().isNotFound());
	}

}
