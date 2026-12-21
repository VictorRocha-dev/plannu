package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The "category report", "tag report" blocks of web/test/reports.test.ts: same data, same totals, grouping and order.
 */
class CategoryReportEndpointTests extends ReportsTestBase {

	private ApiTestSupport api;
	private String checking;
	private String savings;
	private String card;
	private String car;
	private String fuel;
	private String sales;

	@BeforeEach
	void arrange() throws Exception {
		ReportsFixture fixture = new ReportsFixture(user());
		api = fixture.api;
		checking = fixture.checking;
		savings = fixture.savings;
		card = fixture.card;
		car = fixture.car;
		fuel = fixture.fuel;
		sales = fixture.sales;
	}

	private JsonNode report(String query) throws Exception {
		return json(api, "/reports/categories?month=2026-12" + query);
	}

	@Test
	void countsUnpaidItemsButNotAdjustmentsTransfersOrInvoicePayments() throws Exception {
		tx(api, unpaid(in(expense(checking, "Fuel", 1000, "2026-12-20"), fuel)));
		tx(api, in(expense(checking, "Car", 200, "2026-12-06"), car));
		balanceOf(api, checking, -50, "2026-12-07");
		Map<String, Object> transfer = new HashMap<>(expense(checking, "Move", 9999, "2026-12-07"));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", savings);
		tx(api, transfer);
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", checking, "amountCents", 8888, "date", "2026-12-07")).andExpect(status().isCreated());

		JsonNode expenses = report("").get("expenses");
		assertThat(expenses.get("totalCents").asLong()).isEqualTo(1200);
		assertThat(groups(expenses)).isEqualTo("Carro=1200");
		JsonNode children = expenses.at("/groups/0/children");
		assertThat(children.get(0).get("name").asText()).isEqualTo("Gasolina");
		assertThat(children.get(0).get("isParent").asBoolean()).isFalse();
		assertThat(children.get(0).get("totalCents").asLong()).isEqualTo(1000);
		assertThat(children.get(1).get("name").asText()).isEqualTo("Carro");
		assertThat(children.get(1).get("isParent").asBoolean()).isTrue();
		assertThat(children.get(1).get("totalCents").asLong()).isEqualTo(200);
		assertThat(expenses.at("/groups/0/share").asDouble()).isEqualTo(1.0);
		assertThat(children.get(0).get("rows").get(0).get("description").asText()).isEqualTo("Fuel");
		assertThat(children.get(0).get("rows").get(0).get("amountCents").asLong()).isEqualTo(-1000);
		assertThat(children.get(0).get("rows").get(0).get("paid").asBoolean()).isFalse();
		assertThat(report("").at("/incomes/totalCents").asLong()).isZero();
		assertThat(report("&paid=false").at("/expenses/totalCents").asLong()).isEqualTo(1000);
		assertThat(report("&paid=true").at("/expenses/totalCents").asLong()).isEqualTo(200);
		assertThat(report("&categoryIds=" + car).at("/expenses/totalCents").asLong()).isEqualTo(200);
	}

	@Test
	void movesCardItemsAndOnlyThemWithTheDateBasis() throws Exception {
		tx(api, installments(in(cardExpense(card, "Watch", 30000, "2026-12-11"), fuel), 3));
		tx(api, in(expense(checking, "Account item", 600, "2026-12-05"), car));
		assertThat(total("PURCHASE", "2026-12")).isEqualTo(30600);
		assertThat(total("PURCHASE", "2026-11")).isZero();
		assertThat(total("INSTALLMENT", "2026-12")).isEqualTo(10600);
		assertThat(total("INVOICE", "2026-12")).isEqualTo(600);
		assertThat(total("INVOICE", "2027-01")).isEqualTo(10000);
		JsonNode january = json(api, "/reports/categories?month=2027-01&basis=INVOICE");
		assertThat(january.at("/expenses/groups/0/children/0/rows/0/reportDate").asText()).isEqualTo("2027-01-10");
	}

	private long total(String basis, String month) throws Exception {
		return json(api, "/reports/categories?basis=" + basis + "&month=" + month).at("/expenses/totalCents").asLong();
	}

	@Test
	void addsUpTheChosenAccountsAndCards() throws Exception {
		tx(api, in(expense(checking, "A", 1, "2026-12-01"), car));
		tx(api, in(expense(savings, "B", 10, "2026-12-01"), car));
		tx(api, in(cardExpense(card, "C", 100, "2026-12-01"), car));
		assertThat(report("&accountIds=" + checking).at("/expenses/totalCents").asLong()).isEqualTo(1);
		assertThat(report("&accountIds=" + checking + "&cardIds=" + card).at("/expenses/totalCents").asLong()).isEqualTo(101);
	}

	@Test
	void groupsIncomesAndRanksTiesByName() throws Exception {
		String food = category(api, "Comida", "EXPENSE");
		String water = category(api, "Água", "EXPENSE");
		String bills = category(api, "Boletos", "EXPENSE");
		tx(api, in(expense(checking, "x", 500, "2026-12-01"), food));
		tx(api, in(expense(checking, "x", 500, "2026-12-02"), water));
		tx(api, in(expense(checking, "x", 500, "2026-12-03"), bills));
		tx(api, in(expense(checking, "uncategorized", 700, "2026-12-03"), null));
		tx(api, in(income(checking, "Sale", 3000, "2026-12-04"), sales));
		JsonNode report = report("");
		assertThat(groups(report.get("expenses"))).isEqualTo("Sem categoria=700, Água=500, Boletos=500, Comida=500");
		assertThat(report.at("/expenses/groups/0/key").asText()).isEqualTo("none");
		assertThat(report.at("/expenses/groups/0/color").asText()).isEqualTo("9ca3af");
		assertThat(report.at("/expenses/groups/0/children/0/isParent").asBoolean()).isTrue();
		assertThat(report.at("/expenses/groups/0/share").asDouble()).isEqualTo(700.0 / 2200);
		assertThat(groups(report.get("incomes"))).isEqualTo("Faturamento=3000");
	}

	@Test
	void spreadsEachCategoryOverThePeriods() throws Exception {
		tx(api, in(expense(checking, "x", 100, "2026-12-01"), fuel));
		tx(api, in(expense(checking, "x", 30, "2026-12-08"), car));
		JsonNode weekly = json(api, "/reports/categories/series?month=2026-12&period=WEEKLY&basis=PURCHASE");
		assertThat(weekly.get("periods")).hasSize(5);
		assertThat(weekly.at("/periods/0/label").asText()).isEqualTo("30 Nov à 06 Dez");
		assertThat(weekly.at("/expenses/lines/0/name").asText()).isEqualTo("Carro");
		assertThat(weekly.at("/expenses/lines/0/valuesCents").toString()).isEqualTo("[100,30,0,0,0]");
		JsonNode monthly = json(api, "/reports/categories/series?month=2026-12&period=MONTHLY");
		assertThat(monthly.at("/expenses/lines/0/valuesCents").toString()).isEqualTo("[0,0,0,0,0,0,0,0,0,0,0,130]");
		JsonNode daily = json(api, "/reports/categories/series?month=2026-12");
		assertThat(daily.get("periods")).hasSize(31);
		assertThat(daily.at("/expenses/lines/0/valuesCents/0").asLong()).isEqualTo(100);
		assertThat(daily.at("/expenses/lines/0/valuesCents/7").asLong()).isEqualTo(30);
		get(api, "/reports/categories/series?month=2026-12&period=CUMULATIVE").andExpect(status().isBadRequest());
	}

	@Test
	void countsARowInEachOfItsTagsAndIgnoresUntaggedRows() throws Exception {
		String trip = api.create("/tags", Map.of("name", "trip"));
		String work = api.create("/tags", Map.of("name", "work"));
		Map<String, Object> tagged = in(expense(checking, "Tagged", 100, "2026-12-01"), car);
		tagged.put("tagIds", java.util.List.of(trip, work));
		tx(api, tagged);
		tx(api, in(expense(checking, "Untagged", 999, "2026-12-01"), car));
		JsonNode report = json(api, "/reports/tags?month=2026-12&basis=PURCHASE");
		assertThat(groups(report.get("expenses"))).isEqualTo("trip=100, work=100");
		assertThat(report.at("/expenses/totalCents").asLong()).isEqualTo(200);
		assertThat(report.at("/expenses/groups/0/share").asDouble()).isEqualTo(0.5);
		assertThat(report.at("/expenses/groups/0/children/0/rows/0/description").asText()).isEqualTo("Tagged");
		assertThat(report.get("sharedTags").asBoolean()).isTrue();
		assertThat(json(api, "/reports/tags?month=2026-11").get("sharedTags").asBoolean()).isFalse();
	}

	@Test
	void rejectsAnInvalidMonth() throws Exception {
		get(api, "/reports/categories?month=2026-13").andExpect(status().isBadRequest());
		get(api, "/reports/categories?basis=NOPE").andExpect(status().isBadRequest());
	}

}
