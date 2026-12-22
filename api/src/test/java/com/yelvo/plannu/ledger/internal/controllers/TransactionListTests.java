package com.yelvo.plannu.ledger.internal.controllers;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.ledger.internal.LedgerTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * The transactions list: its filters and its totals bar (repo.ts listTransactions and totals.ts of the old app).
 */
class TransactionListTests extends LedgerTestBase {

	private static final String DECEMBER = "start=2026-12-01&end=2026-12-31";

	private org.springframework.test.web.servlet.ResultActions search(ApiTestSupport api, String text) throws Exception {
		return api.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/transactions")
			.param("start", "2026-12-01").param("end", "2026-12-31").param("search", text));
	}

	@Test
	void listsThePeriodNewestFirstWithItsTotals() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		tx(api, income(account, "Salário", 400000, "2026-12-05"));
		tx(api, expense(account, "Mercado", 20000, "2026-12-10"));
		tx(api, expense(account, "Outro mês", 999, "2027-01-02"));
		tx(api, expense(account, "Mercado 2", 5000, "2026-12-10"));

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER)
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.items.length()").value(3))
			.andExpect(jsonPath("$.items[0].description").value("Mercado 2"))
			.andExpect(jsonPath("$.items[1].description").value("Mercado"))
			.andExpect(jsonPath("$.items[2].description").value("Salário"))
			.andExpect(jsonPath("$.totals.income").value(400000))
			.andExpect(jsonPath("$.totals.expense").value(-25000))
			.andExpect(jsonPath("$.totals.transfers").value(0))
			.andExpect(jsonPath("$.totals.total").value(375000));
	}

	private static List<String> descriptions(com.yelvo.plannu.ApiTestSupport api, String query, ObjectMapperHolder mapper) throws Exception {
		var items = mapper.json.readTree(api.call(HttpMethod.GET, "/transactions?" + DECEMBER + query).andReturn().getResponse()
			.getContentAsString()).get("items");
		List<String> out = new java.util.ArrayList<>();
		items.forEach(i -> out.add(i.get("description").asText()));
		out.sort(String::compareTo);
		return out;
	}

	private record ObjectMapperHolder(tools.jackson.databind.ObjectMapper json) {
	}

	/** Parity with listTransactions (repo.ts) and totals.ts: adjustments count by their sign; bill payments are expenses. */
	@Test
	void theTypeFilterCountsAdjustmentsBySignAndBillPaymentsAsExpenses() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 505000);
		tx(api, income(account, "Income", 1000, "2026-12-02"));
		tx(api, expense(account, "Expense", 1000, "2026-12-03"));
		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 5000, "date", "2026-12-04"));
		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 100, "date", "2026-12-05"));
		tx(api, cardExpense(card, "Card purchase", 700, "2026-12-01"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2026-12/payments",
			Map.of("accountId", account, "amountCents", 700, "date", "2026-12-06"));
		ObjectMapperHolder mapper = new ObjectMapperHolder(json);
		List<String> adjustments = descriptions(api, "&kinds=INCOME&kinds=EXPENSE&kinds=TRANSFER", mapper).stream()
			.filter(d -> !List.of("Income", "Expense", "Card purchase").contains(d)).toList();
		// Without an origin filter the payment is left out (the list would count the card purchases twice).
		org.assertj.core.api.Assertions.assertThat(adjustments).hasSize(2);
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "&kinds=INCOME", mapper)).hasSize(2)
			.contains("Income").doesNotContain("Expense", "Card purchase");
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "&kinds=EXPENSE", mapper)).hasSize(3)
			.contains("Expense", "Card purchase").doesNotContain("Income");
		// As a bank statement (accounts alone) the payment is there, and it is an expense.
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "&kinds=EXPENSE&accountIds=" + account, mapper)).hasSize(3)
			.doesNotContain("Card purchase");
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "&kinds=INCOME&accountIds=" + account, mapper)).hasSize(2);
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "&accountIds=" + account, mapper)).hasSize(5);
		org.assertj.core.api.Assertions.assertThat(descriptions(api, "", mapper)).hasSize(5);
	}

	@Test
	void theBoundsOfThePeriodAreInclusiveAndBothAreRequired() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		tx(api, expense(account, "First", 1, "2026-12-01"));
		tx(api, expense(account, "Last", 1, "2026-12-31"));

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER).andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?start=2026-12-01").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/transactions?start=x&end=y").andExpect(status().isBadRequest());
	}

	@Test
	void filtersByAccountsIncludingTheDestinationOfATransfer() throws Exception {
		ApiTestSupport api = user();
		String a = account(api, "A");
		String b = account(api, "B");
		String c = account(api, "C");
		tx(api, expense(a, "On A", 100, "2026-12-02"));
		tx(api, expense(c, "On C", 100, "2026-12-02"));
		Map<String, Object> transfer = expense(b, "B to A", 100, "2026-12-03");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", a);
		tx(api, transfer);

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + a)
			.andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + a + "," + c)
			.andExpect(jsonPath("$.items.length()").value(3));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + a + "&accountIds=" + c)
			.andExpect(jsonPath("$.items.length()").value(3));
	}

	@Test
	void countsTransfersByDirectionOnlyInTheStatementOfASingleAccount() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Checking");
		String savings = account(api, "Savings");
		Map<String, Object> transfer = expense(savings, "Guardar", 50000, "2026-12-03");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", checking);
		tx(api, transfer);

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + checking)
			.andExpect(jsonPath("$.totals.transfers").value(50000)).andExpect(jsonPath("$.totals.total").value(50000));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + savings)
			.andExpect(jsonPath("$.totals.transfers").value(-50000));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + checking + "," + savings)
			.andExpect(jsonPath("$.totals.transfers").value(0));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER).andExpect(jsonPath("$.totals.total").value(0));
	}

	@Test
	void billPaymentsAppearOnlyInTheStatementOfAnAccount() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String card = card(api, 4, 10, 100000);
		tx(api, cardExpense(card, "Compra", 82500, "2026-12-11"));
		api.call(HttpMethod.POST, "/cards/" + card + "/invoices/2027-01/payments",
			Map.of("accountId", account, "amountCents", 82500, "date", "2026-12-20")).andExpect(status().isCreated());

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER)
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.totals.expense").value(-82500));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&cardIds=" + card)
			.andExpect(jsonPath("$.items.length()").value(1));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + account + "&cardIds=" + card)
			.andExpect(jsonPath("$.items.length()").value(1));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&accountIds=" + account)
			.andExpect(jsonPath("$.items.length()").value(1))
			.andExpect(jsonPath("$.items[0].type").value("INVOICE_PAYMENT"));
	}

	@Test
	void filtersByKindWithAdjustmentsCountingByTheirSign() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String other = account(api, "Other");
		tx(api, income(account, "Salário", 1000, "2026-12-02"));
		tx(api, expense(account, "Mercado", 100, "2026-12-02"));
		Map<String, Object> transfer = expense(account, "Mover", 100, "2026-12-02");
		transfer.put("kind", "TRANSFER");
		transfer.put("toAccountId", other);
		tx(api, transfer);
		// balance 900 -> 2000 posts a positive adjustment; 2000 -> 50 a negative one
		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 2000, "date", "2026-12-04"));
		api.call(HttpMethod.POST, "/transactions/adjustments", Map.of("accountId", account, "targetCents", 50, "date", "2026-12-05"));

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&kinds=INCOME").andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&kinds=EXPENSE").andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&kinds=TRANSFER").andExpect(jsonPath("$.items.length()").value(1));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&kinds=INCOME,TRANSFER").andExpect(jsonPath("$.items.length()").value(3));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&kinds=BOGUS").andExpect(status().isBadRequest());
	}

	@Test
	void filteringByACategoryIncludesItsSubcategories() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String main = api.create("/categories", Map.of("name", "Casa", "kind", "EXPENSE", "color", "aa", "icon", "home"));
		Map<String, Object> subBody = new HashMap<>(Map.of("name", "Luz", "kind", "EXPENSE", "color", "aa", "icon", "bolt"));
		subBody.put("parentId", main);
		String sub = api.create("/categories", subBody);
		String other = api.create("/categories", Map.of("name", "Lazer", "kind", "EXPENSE", "color", "aa", "icon", "fun"));
		for (String[] row : new String[][] {{"main", main}, {"sub", sub}, {"other", other}, {"none", null}}) {
			Map<String, Object> body = expense(account, row[0], 100, "2026-12-02");
			body.put("categoryId", row[1]);
			tx(api, body);
		}

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&categoryIds=" + main)
			.andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&categoryIds=" + sub)
			.andExpect(jsonPath("$.items.length()").value(1));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&categoryIds=" + sub + "," + other)
			.andExpect(jsonPath("$.items.length()").value(2));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&categoryIds=" + java.util.UUID.randomUUID())
			.andExpect(jsonPath("$.items.length()").value(0));
	}

	@Test
	void filtersByTagsAndSearchesDescriptionAndNotesWithoutWildcards() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Itau");
		String casa = api.create("/tags", Map.of("name", "Casa"));
		String viagem = api.create("/tags", Map.of("name", "Viagem"));
		Map<String, Object> tagged = expense(account, "Hotel", 100, "2026-12-02");
		tagged.put("tagIds", List.of(casa, viagem));
		tx(api, tagged);
		Map<String, Object> noted = expense(account, "Padaria", 100, "2026-12-02");
		noted.put("notes", "Pão de queijo 100%");
		tx(api, noted);
		tx(api, expense(account, "Mercado_Livre", 100, "2026-12-02"));

		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&tagIds=" + casa).andExpect(jsonPath("$.items.length()").value(1));
		api.call(HttpMethod.GET, "/transactions?" + DECEMBER + "&tagIds=" + casa + "," + viagem)
			.andExpect(jsonPath("$.items.length()").value(1));
		search(api, "HOTEL").andExpect(jsonPath("$.items.length()").value(1));
		search(api, "queijo").andExpect(jsonPath("$.items.length()").value(1));
		search(api, "100%").andExpect(jsonPath("$.items.length()").value(1));
		search(api, "%").andExpect(jsonPath("$.items.length()").value(1));
		search(api, "Mercado_").andExpect(jsonPath("$.items.length()").value(1));
		search(api, "Mercado-").andExpect(jsonPath("$.items.length()").value(0));
		search(api, "  ").andExpect(jsonPath("$.items.length()").value(3));
	}

}
