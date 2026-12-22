package com.yelvo.plannu.ledger.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class TransactionToolsTests extends McpTestBase {

	private static Map<String, Object> expense(String account, String description, int cents, String date) {
		return new HashMap<>(Map.of("kind", "EXPENSE", "description", description, "amountCents", cents, "date", date, "accountId", account));
	}

	private static JsonNode first(JsonNode created) {
		return created.path("created").get(0);
	}

	@Test
	void createsASingleExpenseReadsItAndTheTotalsAndEditsIt() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));

		JsonNode created = user.call("transactions_create", expense(account, "Mercado", 12345, "2026-01-10"));
		assertThat(created.path("createdCount").asInt()).isEqualTo(1);
		JsonNode row = first(created);
		assertThat(row.path("amountCents").asLong()).isEqualTo(-12345);
		assertThat(row.path("amountFormatted").asText()).isEqualTo("-R$ 123,45");
		assertThat(row.path("paid").asBoolean()).isTrue();
		String id = row.path("id").asText();

		JsonNode listed = user.call("transactions_list", Map.of("start", "2026-01-01", "end", "2026-01-31"));
		assertThat(listed.path("count").asInt()).isEqualTo(1);
		assertThat(listed.path("truncated").asBoolean()).isFalse();
		assertThat(listed.path("totals").path("expenseFormatted").asText()).isEqualTo("-R$ 123,45");

		JsonNode edited = user.call("transactions_update", Map.of("id", id, "description", "Feira", "amountCents", 500, "notes", "x"));
		assertThat(edited.get(0).path("description").asText()).isEqualTo("Feira");
		assertThat(edited.get(0).path("notes").asText()).isEqualTo("x");
		JsonNode cleared = user.call("transactions_update", Map.of("id", id, "clear", List.of("notes")));
		assertThat(cleared.get(0).has("notes")).isFalse();
		assertThat(user.fail("transactions_update", Map.of("id", id, "clear", List.of("amountCents"))).path("status").asInt()).isEqualTo(400);

		assertThat(user.call("accounts_list").get(0).path("balanceCents").asLong()).isEqualTo(-500);
	}

	@Test
	void aFutureDateIsPendingAndCanBeMarkedPaidAndUnpaid() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		String id = first(user.call("transactions_create", expense(account, "Futuro", 1000, "2099-01-10"))).path("id").asText();
		assertThat(user.call("transactions_list", Map.of("ids", List.of(id))).path("items").get(0).path("paid").asBoolean()).isFalse();

		assertThat(user.call("transactions_mark_paid", Map.of("ids", List.of(id), "paid", true)).path("processed").asInt()).isEqualTo(1);
		assertThat(user.call("transactions_list", Map.of("ids", List.of(id))).path("items").get(0).path("paid").asBoolean()).isTrue();
		user.call("transactions_mark_paid", Map.of("ids", List.of(id), "paid", false));
		assertThat(user.call("transactions_list", Map.of("ids", List.of(id))).path("items").get(0).path("paid").asBoolean()).isFalse();
	}

	@Test
	void installmentsAndFixedSeriesAreWrittenAndOnlyTheFirstOnesAreListed() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		String card = user.id("cards_save", Map.of("name", "Visa", "limitCents", 1000000, "closingDay", 5, "dueDay", 12));

		Map<String, Object> plan = new HashMap<>(Map.of("kind", "EXPENSE", "description", "Geladeira", "amountCents", 120000, "date", "2026-02-03",
			"cardId", card, "repeat", "INSTALLMENT", "installments", 24, "periodicity", "MONTHLY"));
		JsonNode installments = user.call("transactions_create", plan);
		assertThat(installments.path("createdCount").asInt()).isEqualTo(24);
		assertThat(installments.path("created").size()).isEqualTo(12);
		assertThat(first(installments).path("amountCents").asLong()).isEqualTo(-5000);
		assertThat(first(installments).path("installmentTotal").asInt()).isEqualTo(24);

		JsonNode each = user.call("transactions_create", new HashMap<>(Map.of("kind", "EXPENSE", "description", "TV", "amountCents", 10000,
			"date", "2026-02-03", "cardId", card, "repeat", "INSTALLMENT", "installments", 3, "installmentValue", "EACH")));
		assertThat(first(each).path("amountCents").asLong()).isEqualTo(-10000);

		JsonNode fixed = user.call("transactions_create", new HashMap<>(Map.of("kind", "EXPENSE", "description", "Aluguel", "amountCents", 100000,
			"date", "2026-02-05", "accountId", account, "repeat", "FIXED")));
		assertThat(fixed.path("createdCount").asInt()).isGreaterThan(12);
		String series = first(fixed).path("id").asText();

		JsonNode future = user.call("transactions_delete", Map.of("id", series, "scope", "FUTURE"));
		assertThat(future.path("deleted").asInt()).isEqualTo(fixed.path("createdCount").asInt());
		JsonNode all = user.call("transactions_delete", Map.of("id", first(installments).path("id").asText(), "scope", "ALL"));
		assertThat(all.path("deleted").asInt()).isEqualTo(24);
	}

	@Test
	void aTransferMovesMoneyBetweenAccounts() throws Exception {
		McpUser user = newUser();
		String from = user.id("accounts_save", Map.of("name", "Origem", "initialBalanceCents", 100000));
		String to = user.id("accounts_save", Map.of("name", "Destino"));

		JsonNode transfer = user.call("transactions_create", Map.of("kind", "TRANSFER", "description", "Guardar", "amountCents", 30000,
			"date", "2026-01-10", "accountId", from, "toAccountId", to));
		assertThat(first(transfer).path("type").asText()).isEqualTo("TRANSFER");

		JsonNode accounts = user.call("accounts_list");
		assertThat(accounts.get(0).path("balanceCents").asLong()).isEqualTo(70000);
		assertThat(accounts.get(1).path("balanceCents").asLong()).isEqualTo(30000);
	}

	@Test
	void listLimitsRowsAndSaysSo() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		for (int i = 1; i <= 3; i++) {
			user.call("transactions_create", expense(account, "Item " + i, 100 * i, "2026-03-0" + i));
		}

		JsonNode page = user.call("transactions_list", Map.of("start", "2026-03-01", "end", "2026-03-31", "limit", 2));
		assertThat(page.path("count").asInt()).isEqualTo(3);
		assertThat(page.path("truncated").asBoolean()).isTrue();
		assertThat(page.path("items").size()).isEqualTo(2);
		assertThat(page.path("items").get(0).path("description").asText()).isEqualTo("Item 3");
		assertThat(user.call("transactions_list", Map.of("start", "2026-03-01", "end", "2026-03-31", "search", "item 2")).path("count").asInt()).isEqualTo(1);
		assertThat(user.fail("transactions_list", Map.of("start", "2026-03-01", "end", "2026-03-31", "limit", 9999)).path("errors").get(0).path("field").asText())
			.isEqualTo("limit");
		assertThat(user.fail("transactions_list", Map.of("start", "2026-03-01")).path("errors").get(0).path("message").asText()).isEqualTo("Informe o período.");
	}

	@Test
	void bulkChangesDeletesDuplicatesAndAdjustsTheBalance() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		String category = user.id("categories_save", Map.of("name", "Casa", "kind", "EXPENSE"));
		String a = first(user.call("transactions_create", expense(account, "A", 100, "2026-01-10"))).path("id").asText();
		String b = first(user.call("transactions_create", expense(account, "B", 200, "2026-01-11"))).path("id").asText();

		assertThat(user.call("transactions_bulk_update", Map.of("ids", List.of(a, b), "operation", "SET_CATEGORY", "categoryId", category))
			.path("processed").asInt()).isEqualTo(2);
		assertThat(user.call("transactions_list", Map.of("ids", List.of(a))).path("items").get(0).path("categoryId").asText()).isEqualTo(category);
		assertThat(user.fail("transactions_bulk_update", Map.of("ids", List.of(a), "operation", "DELETE")).path("status").asInt()).isEqualTo(400);

		JsonNode copy = user.call("transactions_duplicate", Map.of("id", a));
		assertThat(copy.path("description").asText()).isEqualTo("A");
		assertThat(user.call("transactions_list", Map.of("start", "2026-01-01", "end", "2026-01-31")).path("count").asInt()).isEqualTo(3);

		assertThat(user.call("transactions_bulk_delete", Map.of("ids", List.of(a, b))).path("processed").asInt()).isEqualTo(2);
		assertThat(user.call("transactions_list", Map.of("start", "2026-01-01", "end", "2026-01-31")).path("count").asInt()).isEqualTo(1);

		JsonNode adjust = user.call("transactions_adjust_balance", Map.of("accountId", account, "targetCents", 50000, "date", "2026-01-20"));
		assertThat(adjust.path("deltaCents").asLong()).isEqualTo(50100);
		assertThat(user.call("transactions_adjust_balance", Map.of("accountId", account, "targetCents", 50000, "date", "2026-01-20")).path("deltaCents").asLong()).isZero();
		assertThat(user.call("accounts_list").get(0).path("balanceCents").asLong()).isEqualTo(50000);
	}

	@Test
	void otherPeopleCannotReadOrChangeMyTransactions() throws Exception {
		McpUser mine = newUser();
		McpUser theirs = newUser();
		String account = mine.id("accounts_save", Map.of("name", "Conta"));
		String id = first(mine.call("transactions_create", expense(account, "Segredo", 100, "2026-01-10"))).path("id").asText();

		assertThat(theirs.call("transactions_list", Map.of("ids", List.of(id))).path("count").asInt()).isZero();
		assertThat(theirs.call("transactions_list", Map.of("start", "2026-01-01", "end", "2026-12-31")).path("count").asInt()).isZero();
		assertThat(theirs.fail("transactions_update", Map.of("id", id, "description", "Roubado")).path("status").asInt()).isEqualTo(404);
		assertThat(theirs.fail("transactions_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
		assertThat(theirs.fail("transactions_duplicate", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
		assertThat(theirs.fail("transactions_create", expense(account, "Na conta dos outros", 100, "2026-01-10")).path("status").asInt()).isGreaterThanOrEqualTo(400);
		assertThat(mine.call("transactions_list", Map.of("ids", List.of(id))).path("items").get(0).path("description").asText()).isEqualTo("Segredo");
	}

	@Test
	void invalidCreateAnswersWithTheApiMessages() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));

		JsonNode error = user.fail("transactions_create", expense(account, " ", 0, "2026-01-10"));

		List<String> messages = error.path("errors").findValues("message").stream().map(JsonNode::asText).toList();
		assertThat(messages).contains("Informe uma descrição.", "Informe um valor maior que zero.");
	}

	@Test
	void inputLimitsAreCheckedBeforeAnythingRuns() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		List<String> many = java.util.stream.IntStream.range(0, 201).mapToObj(i -> java.util.UUID.randomUUID().toString()).toList();

		assertThat(user.fail("transactions_list", Map.of("ids", many)).path("errors").get(0).path("field").asText()).isEqualTo("ids");
		assertThat(user.fail("transactions_list", Map.of("end", "2026-01-31")).path("errors").get(0).path("field").asText()).isEqualTo("start");
		assertThat(user.fail("transactions_list", Map.of("start", "2026-01-31")).path("errors").get(0).path("field").asText()).isEqualTo("end");
		assertThat(user.fail("transactions_bulk_delete", Map.of("ids", many)).path("errors").get(0).path("field").asText()).isEqualTo("ids");
		assertThat(user.fail("transactions_bulk_update", Map.of("ids", many, "operation", "SET_CATEGORY")).path("status").asInt()).isEqualTo(400);
		assertThat(user.fail("transactions_bulk_update", Map.of("ids", List.of(java.util.UUID.randomUUID().toString()), "operation", "PAID"))
			.path("status").asInt()).isEqualTo(400);
		assertThat(user.call("transactions_list", Map.of("start", "2026-01-01", "end", "2026-01-31", "accountIds", List.of(account))).path("count").asInt()).isZero();
	}

	@Test
	void paidCanBeSetExplicitlyAndAChangeCanTargetTheFutureOfASeries() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));
		Map<String, Object> pending = expense(account, "Boleto", 1000, "2026-01-10");
		pending.put("paid", false);
		assertThat(first(user.call("transactions_create", pending)).path("paid").asBoolean()).isFalse();

		Map<String, Object> series = expense(account, "Academia", 9000, "2099-02-05");
		series.put("repeat", "FIXED");
		String id = first(user.call("transactions_create", series)).path("id").asText();
		JsonNode changed = user.call("transactions_update", Map.of("id", id, "amountCents", 10000, "scope", "FUTURE"));
		assertThat(changed.size()).isGreaterThan(1);
		assertThat(changed.get(0).path("amountCents").asLong()).isEqualTo(-10000);
	}

}
