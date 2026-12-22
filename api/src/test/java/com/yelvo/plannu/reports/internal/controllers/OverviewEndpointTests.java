package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The reads behind the widgets of the home: monthTotals, categoryTotals, reportTransactions and pendingItems of
 * web/src/server/repo.ts (the web has no test file for them; the cases follow their comments).
 */
class OverviewEndpointTests extends ReportsTestBase {

	private ReportsFixture f;
	private ApiTestSupport api;

	@BeforeEach
	void arrange() throws Exception {
		f = new ReportsFixture(user());
		api = f.api;
		today("2026-12-14");
	}

	private void pay(String month, long cents) throws Exception {
		api.call(HttpMethod.POST, "/cards/" + f.card + "/invoices/" + month + "/payments",
			Map.of("accountId", f.checking, "amountCents", cents, "date", "2026-12-12")).andExpect(status().isCreated());
	}

	@Test
	void totalsTheMonthOnACashBasisWithTheInvoicesDueInIt() throws Exception {
		tx(api, income(f.checking, "Salary", 5000, "2026-12-02"));
		tx(api, expense(f.checking, "Rent", 300, "2026-12-03"));
		tx(api, income(f.checking, "Other month", 777, "2026-11-30"));
		Map<String, Object> transfer = new HashMap<>(expense(f.checking, "Move", 999, "2026-12-03"));
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", f.savings);
		tx(api, transfer);
		balanceOf(api, f.checking, 1, "2026-12-04");
		tx(api, cardExpense(f.card, "Bought", 600, "2026-12-01"));
		JsonNode open = json(api, "/reports/overview/month-totals?month=2026-12");
		// The invoice (due in December) counts in full while it is open.
		assertThat(open.get("incomeCents").asLong()).isEqualTo(5000);
		assertThat(open.get("expenseCents").asLong()).isEqualTo(-900);
		pay("2026-12", 250);
		// Once something is paid, what was paid counts instead.
		assertThat(json(api, "/reports/overview/month-totals?month=2026-12").get("expenseCents").asLong()).isEqualTo(-550);
		assertThat(json(api, "/reports/overview/month-totals").get("expenseCents").asLong()).isEqualTo(-550);
		assertThat(json(api, "/reports/overview/month-totals?month=2026-11").toString())
			.isEqualTo("{\"incomeCents\":777,\"expenseCents\":0}");
	}

	@Test
	void totalsByCategoryBiggestExpenseFirstWithTheDateOfTheBasis() throws Exception {
		String food = category(api, "Comida", "EXPENSE");
		tx(api, in(expense(f.checking, "a", 100, "2026-12-01"), food));
		tx(api, in(expense(f.checking, "b", 100, "2026-12-02"), food));
		tx(api, in(expense(f.checking, "c", 50, "2026-12-02"), f.car));
		tx(api, expense(f.checking, "d", 30, "2026-12-03"));
		tx(api, income(f.checking, "e", 9999, "2026-12-03"));
		// Bought before the closing of the 4th: the invoice is due on December 10.
		tx(api, in(cardExpense(f.card, "Card", 70, "2026-11-30"), f.car));
		JsonNode purchase = json(api, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31");
		assertThat(totals(purchase)).containsExactly(food + "=-200/2", f.car + "=-50/1", "null=-30/1");
		JsonNode invoice = json(api, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&basis=INVOICE");
		assertThat(totals(invoice)).containsExactly(food + "=-200/2", f.car + "=-120/2", "null=-30/1");
		JsonNode incomes = json(api, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&kind=INCOME");
		assertThat(totals(incomes)).containsExactly("null=9999/1");
		JsonNode byAccount = json(api, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&accountIds=" + f.savings);
		assertThat(byAccount).isEmpty();
		JsonNode byCard = json(api, "/reports/overview/category-totals?start=2026-11-01&end=2026-12-31&cardIds=" + f.card);
		assertThat(totals(byCard)).containsExactly(f.car + "=-70/1");
		get(api, "/reports/overview/category-totals?start=2026-12-31&end=2026-12-01").andExpect(status().isBadRequest());
	}

	@Test
	void filtersTheTotalsByTag() throws Exception {
		String tag = api.create("/tags", Map.of("name", "trip"));
		Map<String, Object> tagged = in(expense(f.checking, "Tagged", 100, "2026-12-01"), f.car);
		tagged.put("tagIds", List.of(tag));
		tx(api, tagged);
		tx(api, in(expense(f.checking, "Untagged", 999, "2026-12-01"), f.car));
		JsonNode result = json(api, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31&tagIds=" + tag);
		assertThat(totals(result)).containsExactly(f.car + "=-100/1");
	}

	private static List<String> totals(JsonNode list) {
		List<String> rows = new ArrayList<>();
		list.forEach(t -> rows.add((t.get("categoryId").isNull() ? "null" : t.get("categoryId").asText()) + "=" + t.get("totalCents").asLong() + "/" + t.get("count").asLong()));
		return rows;
	}

	@Test
	void listsTheMonthsExpensesOfSomeCategoriesNewestFirst() throws Exception {
		String food = category(api, "Comida", "EXPENSE");
		tx(api, in(expense(f.checking, "old", 10, "2026-12-01"), food));
		tx(api, in(expense(f.checking, "new", 20, "2026-12-09"), food));
		tx(api, in(expense(f.checking, "other", 30, "2026-12-05"), f.car));
		tx(api, expense(f.checking, "none", 40, "2026-12-06"));
		tx(api, in(expense(f.checking, "november", 50, "2026-11-30"), food));
		tx(api, in(cardExpense(f.card, "bought in november", 60, "2026-11-30"), food));
		JsonNode rows = json(api, "/reports/overview/category-expenses?month=2026-12&categoryIds=" + food);
		assertThat(descriptions(rows)).containsExactly("new", "old");
		assertThat(rows.get(0).get("amountCents").asLong()).isEqualTo(-20);
		assertThat(descriptions(json(api, "/reports/overview/category-expenses?month=2026-12&uncategorized=true")))
			.containsExactly("none");
		assertThat(descriptions(json(api, "/reports/overview/category-expenses?month=2026-12&uncategorized=true&categoryIds=" + f.car)))
			.containsExactly("none", "other");
		get(api, "/reports/overview/category-expenses?month=2026-12").andExpect(status().isBadRequest());
	}

	@Test
	void everyExpenseRowCarriesItsTransactionIdAndTheFullTransactionsCanBeReadByIdInOneCall() throws Exception {
		String food = category(api, "Comida", "EXPENSE");
		Map<String, Object> first = in(expense(f.checking, "first", 10, "2026-12-01"), food);
		first.put("notes", "with notes");
		String firstId = tx(api, first);
		String secondId = tx(api, in(cardExpense(f.card, "second", 20, "2026-12-09"), food));
		JsonNode rows = json(api, "/reports/overview/category-expenses?month=2026-12&categoryIds=" + food);
		assertThat(rows.get(0).get("id").asText()).isEqualTo(secondId);
		assertThat(rows.get(1).get("id").asText()).isEqualTo(firstId);

		JsonNode full = json(api, "/transactions?ids=" + secondId + "&ids=" + firstId + "&ids=" + java.util.UUID.randomUUID());
		assertThat(full.get("items")).hasSize(2);
		assertThat(full.get("items").get(0).get("id").asText()).isEqualTo(secondId);
		assertThat(full.get("items").get(1).get("notes").asText()).isEqualTo("with notes");
		assertThat(full.get("items").get(1).get("categoryId").asText()).isEqualTo(food);
		// Another workspace sees none of them.
		assertThat(json(user(), "/transactions?ids=" + firstId + "&ids=" + secondId).get("items")).isEmpty();
		// At most 200 ids, and the period is not needed with them.
		String many = java.util.stream.IntStream.range(0, 201).mapToObj(i -> "ids=" + java.util.UUID.randomUUID())
			.collect(java.util.stream.Collectors.joining("&"));
		get(api, "/transactions?" + many).andExpect(status().isBadRequest());
		get(api, "/transactions").andExpect(status().isBadRequest());
	}

	private static List<String> descriptions(JsonNode rows) {
		List<String> values = new ArrayList<>();
		rows.forEach(r -> values.add(r.get("description").asText()));
		return values;
	}

	@Test
	void listsWhatIsPendingOverdueOnesAndTheNextThreeMonthsOldestFirst() throws Exception {
		tx(api, unpaid(expense(f.checking, "Overdue", 100, "2026-12-01")));
		tx(api, unpaid(expense(f.checking, "Soon", 200, "2026-12-20")));
		tx(api, unpaid(expense(f.checking, "Last day", 300, "2027-03-14")));
		tx(api, unpaid(expense(f.checking, "Too far", 400, "2027-03-15")));
		tx(api, expense(f.checking, "Paid", 500, "2026-12-02"));
		tx(api, unpaid(income(f.checking, "Receivable", 600, "2026-12-30")));
		tx(api, cardExpense(f.card, "Card", 700, "2026-12-01"));

		JsonNode toPay = json(api, "/reports/overview/pending");
		assertThat(descriptions(toPay)).containsExactly("Overdue", "Fatura Card", "Soon", "Last day");
		assertThat(toPay.get(0).get("kind").asText()).isEqualTo("TRANSACTION");
		assertThat(toPay.get(0).get("id").asText()).startsWith("t");
		assertThat(toPay.get(0).get("transactionId").asText()).isEqualTo(toPay.get(0).get("id").asText().substring(1));
		assertThat(toPay.get(0).get("amountCents").asLong()).isEqualTo(-100);
		assertThat(toPay.get(0).get("overdue").asBoolean()).isTrue();
		JsonNode invoice = toPay.get(1);
		assertThat(invoice.get("kind").asText()).isEqualTo("INVOICE");
		assertThat(invoice.get("id").asText()).isEqualTo("i" + f.card + "-2026-12");
		assertThat(invoice.get("date").asText()).isEqualTo("2026-12-10");
		assertThat(invoice.get("amountCents").asLong()).isEqualTo(-700);
		assertThat(invoice.get("cardId").asText()).isEqualTo(f.card);
		assertThat(invoice.get("overdue").asBoolean()).isTrue();
		assertThat(toPay.get(2).get("overdue").asBoolean()).isFalse();

		JsonNode toReceive = json(api, "/reports/overview/pending?kind=INCOME");
		assertThat(descriptions(toReceive)).containsExactly("Receivable");
		assertThat(toReceive.get(0).get("amountCents").asLong()).isEqualTo(600);

		pay("2026-12", 700);
		assertThat(descriptions(json(api, "/reports/overview/pending"))).containsExactly("Overdue", "Soon", "Last day");
	}

}
