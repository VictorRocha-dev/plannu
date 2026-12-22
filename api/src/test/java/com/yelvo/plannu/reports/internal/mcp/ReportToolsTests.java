package com.yelvo.plannu.reports.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class ReportToolsTests extends McpTestBase {

	private String account;
	private String category;
	private String tag;

	private McpUser withData() throws Exception {
		McpUser user = newUser();
		account = user.id("accounts_save", Map.of("name", "Conta"));
		category = user.id("categories_save", Map.of("name", "Comida", "kind", "EXPENSE"));
		tag = user.id("tags_save", Map.of("name", "Casa"));
		user.call("transactions_create", new HashMap<>(Map.of("kind", "INCOME", "description", "Salario", "amountCents", 300000, "date", "2026-05-05", "accountId", account)));
		user.call("transactions_create", new HashMap<>(Map.of("kind", "EXPENSE", "description", "Mercado", "amountCents", 20000, "date", "2026-05-06",
			"accountId", account, "categoryId", category, "tagIds", List.of(tag))));
		user.call("transactions_create", new HashMap<>(Map.of("kind", "EXPENSE", "description", "Conta de luz", "amountCents", 15000, "date", java.time.LocalDate.now().plusDays(10).toString(), "accountId", account)));
		return user;
	}

	@Test
	void everyReportAnswersForAMonthWithData() throws Exception {
		McpUser user = withData();

		JsonNode totals = user.call("reports_month_totals", Map.of("month", "2026-05"));
		assertThat(totals.path("incomeCents").asLong()).isEqualTo(300000);
		assertThat(totals.path("expenseFormatted").asText()).isEqualTo("-R$ 200,00");

		JsonNode byCategory = user.call("reports_category_totals", Map.of("start", "2026-05-01", "end", "2026-05-31"));
		assertThat(byCategory.toString()).contains(category);
		assertThat(user.call("reports_category_totals", Map.of("start", "2026-05-01", "end", "2026-05-31", "kind", "INCOME", "basis", "INVOICE")).isArray()).isTrue();

		assertThat(user.call("reports_tags", Map.of("month", "2026-05")).toString()).contains("Casa");
		assertThat(user.call("reports_tags", Map.of("month", "2026-05", "basis", "INVOICE")).toString()).isNotBlank();
		assertThat(user.call("reports_cash_flow", Map.of("month", "2026-05", "period", "MONTHLY", "includeUnpaid", true)).isArray()).isTrue();
		assertThat(user.call("reports_cash_flow", Map.of("month", "2026-05", "accountId", account)).isArray()).isTrue();
		assertThat(user.call("reports_pending").toString()).contains("Conta de luz");
		assertThat(user.call("reports_pending", Map.of("kind", "INCOME")).isArray()).isTrue();
		assertThat(user.call("reports_commitments", Map.of("month", "2026-05")).isObject()).isTrue();
		assertThat(user.call("reports_compare_months", Map.of("first", "2026-04", "second", "2026-05", "wholeMonth", true)).isObject()).isTrue();
		assertThat(user.call("reports_compare_months", Map.of("first", "average", "second", "2026-05")).isObject()).isTrue();
		assertThat(user.call("reports_month_totals").has("incomeCents")).isTrue();
	}

	@Test
	void reportsReadOnlyTheirOwnWorkspaceAndCheckTheirInput() throws Exception {
		McpUser mine = withData();
		McpUser theirs = newUser();

		assertThat(theirs.call("reports_month_totals", Map.of("month", "2026-05")).path("incomeCents").asLong()).isZero();
		assertThat(theirs.call("reports_category_totals", Map.of("start", "2026-05-01", "end", "2026-05-31")).size()).isZero();
		assertThat(theirs.fail("reports_cash_flow", Map.of("month", "2026-05", "accountId", account)).path("status").asInt()).isEqualTo(404);
		assertThat(mine.fail("reports_category_totals", Map.of("start", "2026-06-01", "end", "2026-05-01")).path("status").asInt()).isEqualTo(400);
		assertThat(mine.fail("reports_month_totals", Map.of("month", "2026-5")).path("errors").get(0).path("field").asText()).isEqualTo("month");
		assertThat(mine.fail("reports_compare_months", Map.of("first", "2026-04", "second", "xx")).path("status").asInt()).isEqualTo(400);
	}

}
