package com.yelvo.plannu.reports.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.reports.internal.ReportsFixture;
import com.yelvo.plannu.reports.internal.ReportsTestBase;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Workspace B sees nothing of workspace A in any report, and cannot use A's ids as filters.
 */
class ReportsIsolationTests extends ReportsTestBase {

	private ReportsFixture owner;
	private ApiTestSupport intruder;

	@BeforeEach
	void arrange() throws Exception {
		today("2026-12-14");
		owner = new ReportsFixture(user());
		intruder = user();
		String tag = owner.api.create("/tags", Map.of("name", "secret"));
		Map<String, Object> tagged = in(expense(owner.checking, "Secret", 1000, "2026-12-10"), owner.car);
		tagged.put("tagIds", java.util.List.of(tag));
		tx(owner.api, tagged);
		tx(owner.api, unpaid(income(owner.checking, "Secret income", 500, "2026-12-11")));
		tx(owner.api, installments(cardExpense(owner.card, "Secret watch", 3000, "2026-12-11"), 3));
		tx(owner.api, fixed(unpaid(expense(owner.checking, "Secret rent", 100, "2026-12-12"))));
		tx(owner.api, unpaid(expense(owner.checking, "Secret due", 100, "2026-12-13")));
	}

	@Test
	void theOwnerSeesTheData() throws Exception {
		assertThat(json(owner.api, "/reports/categories?month=2026-12").at("/expenses/totalCents").asLong()).isEqualTo(4200);
		assertThat(json(owner.api, "/reports/overview/pending")).isNotEmpty();
	}

	@Test
	void nothingOfAnotherWorkspaceAppearsInAnyReport() throws Exception {
		JsonNode categories = json(intruder, "/reports/categories?month=2026-12");
		assertThat(categories.at("/expenses/groups")).isEmpty();
		assertThat(categories.at("/incomes/groups")).isEmpty();
		assertThat(json(intruder, "/reports/categories?month=2026-12&categoryIds=" + owner.car + "&accountIds=" + owner.checking
			+ "&cardIds=" + owner.card).at("/expenses/totalCents").asLong()).isZero();
		assertThat(json(intruder, "/reports/categories/series?month=2026-12").at("/expenses/lines")).isEmpty();
		JsonNode tags = json(intruder, "/reports/tags?month=2026-12");
		assertThat(tags.at("/expenses/groups")).isEmpty();
		assertThat(tags.get("sharedTags").asBoolean()).isFalse();
		for (JsonNode row : json(intruder, "/reports/cash-flow?month=2026-12&period=WEEKLY&includeUnpaid=true")) {
			assertThat(row.get("incomeCents").asLong()).isZero();
			assertThat(row.get("expenseCents").asLong()).isZero();
			assertThat(row.get("balanceCents").asLong()).isZero();
		}
		JsonNode commitments = json(intruder, "/reports/commitments?month=2026-12");
		assertThat(commitments.get("plans")).isEmpty();
		assertThat(commitments.get("fixed")).isEmpty();
		assertThat(commitments.at("/months/0/totalCents").asLong()).isZero();
		JsonNode comparison = json(intruder, "/reports/comparison?first=average&second=2026-12");
		assertThat(comparison.at("/expenses/up")).isEmpty();
		assertThat(json(intruder, "/reports/overview/month-totals?month=2026-12").toString())
			.isEqualTo("{\"incomeCents\":0,\"expenseCents\":0}");
		assertThat(json(intruder, "/reports/overview/category-totals?start=2026-12-01&end=2026-12-31")).isEmpty();
		assertThat(json(intruder, "/reports/overview/category-expenses?month=2026-12&categoryIds=" + owner.car + "&uncategorized=true")).isEmpty();
		assertThat(json(intruder, "/reports/overview/pending")).isEmpty();
		assertThat(json(intruder, "/reports/overview/pending?kind=INCOME")).isEmpty();
	}

	@Test
	void anotherWorkspacesAccountIsNotFoundInTheCashFlow() throws Exception {
		intruder.call(HttpMethod.GET, "/reports/cash-flow?accountId=" + owner.checking).andExpect(status().isNotFound());
	}

}
