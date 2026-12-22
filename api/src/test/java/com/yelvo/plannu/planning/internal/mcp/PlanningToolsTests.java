package com.yelvo.plannu.planning.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class PlanningToolsTests extends McpTestBase {

	private static Map<String, Object> part(String name, String kind, long cents) {
		return new HashMap<>(Map.of("name", name, "icon", "home", "color", "5468dc", "kind", kind, "amountCents", cents));
	}

	@Test
	void theBudgetIsCreatedReadByMonthChangedPerMonthResetAndDeleted() throws Exception {
		McpUser user = newUser();
		assertThat(user.fail("budget_get", Map.of()).path("status").asInt()).isEqualTo(404);

		Map<String, Object> plan = Map.of("totalCents", 500000, "parts", List.of(part("Casa", "SPENDING", 200000), part("Guardar", "SAVING", 100000)));
		JsonNode saved = user.call("budget_save", Map.of("plan", plan));
		assertThat(saved.path("totalFormatted").asText()).isEqualTo("R$ 5.000,00");
		String casa = saved.path("parts").get(0).path("id").asText();

		JsonNode month = user.call("budget_get", Map.of("month", "2026-05"));
		assertThat(month.path("month").asText()).isEqualTo("2026-05");
		assertThat(month.path("parts").size()).isEqualTo(2);

		JsonNode custom = user.call("budget_month_save", Map.of("month", "2026-05", "totalCents", 450000, "amounts", Map.of(casa, 150000)));
		assertThat(custom.path("adjusted").asBoolean()).isTrue();
		user.call("budget_month_reset", Map.of("month", "2026-05"));
		assertThat(user.call("budget_get", Map.of("month", "2026-05")).path("adjusted").asBoolean()).isFalse();

		Map<String, Object> keepOnlyCasa = Map.of("totalCents", 500000, "parts", List.of(Map.of("id", casa, "name", "Casa", "icon", "home",
			"color", "5468dc", "kind", "SPENDING", "amountCents", 200000)));
		assertThat(user.call("budget_save", Map.of("plan", keepOnlyCasa)).path("parts").size()).isEqualTo(1);

		assertThat(user.failText("budget_save", Map.of("plan", Map.of("totalCents", 1, "parts", List.of(Map.of("name", "x", "icon", "home", "color", "5468dc", "kind", "SPENDING"))))))
			.contains("input validation failed");
		assertThat(user.fail("budget_get", Map.of("month", "maio")).path("errors").get(0).path("message").asText()).isEqualTo("Mês inválido.");
		user.call("budget_delete");
		assertThat(user.fail("budget_get", Map.of()).path("status").asInt()).isEqualTo(404);
	}

	@Test
	void theReserveIsPlannedMovedYieldedAndDeleted() throws Exception {
		McpUser user = newUser();
		assertThat(user.fail("reserve_get", Map.of()).path("status").asInt()).isEqualTo(404);
		String checking = user.id("accounts_save", Map.of("name", "Corrente", "initialBalanceCents", 300000));

		Map<String, Object> plan = new HashMap<>(Map.of("targetCents", 1000000, "extraCents", 0, "accountIds", List.of(), "yieldKind", "NONE",
			"cdiShare", 1.0, "cdiRate", 0.1, "fixedRate", 0.1, "planMode", "MONTHLY", "monthlyCents", 50000));
		JsonNode saved = user.call("reserve_save", Map.of("plan", plan, "newAccount", Map.of("name", "Reserva", "balanceCents", 200000)));
		String reserveAccount = saved.path("accountId").asText();
		assertThat(saved.path("reserve").path("currentCents").asLong()).isEqualTo(200000);

		user.call("reserve_move", Map.of("kind", "DEPOSIT", "amountCents", 50000, "accountId", reserveAccount, "otherAccountId", checking, "date", "2026-01-10"));
		JsonNode withDetails = user.call("reserve_get", Map.of("movements", 10, "historyMonths", 3));
		assertThat(withDetails.path("reserve").path("currentFormatted").asText()).isEqualTo("R$ 2.500,00");
		assertThat(withDetails.path("movements").size()).isGreaterThanOrEqualTo(1);
		assertThat(withDetails.path("history").size()).isGreaterThanOrEqualTo(1);

		user.call("reserve_post_yield", Map.of("accountId", reserveAccount, "amountCents", 1234));
		assertThat(user.call("reserve_get").path("reserve").path("currentCents").asLong()).isEqualTo(251234);
		assertThat(user.fail("reserve_move", Map.of("kind", "WITHDRAWAL", "amountCents", 99999999, "accountId", reserveAccount, "date", "2026-01-11")).path("status").asInt()).isEqualTo(400);
		assertThat(user.fail("reserve_get", Map.of("movements", 0)).path("errors").get(0).path("field").asText()).isEqualTo("movements");

		user.call("reserve_delete");
		assertThat(user.fail("reserve_get", Map.of()).path("status").asInt()).isEqualTo(404);
		assertThat(user.call("accounts_list").size()).isEqualTo(2);
	}

}
