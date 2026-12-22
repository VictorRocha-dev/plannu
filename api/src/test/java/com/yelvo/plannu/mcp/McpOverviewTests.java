package com.yelvo.plannu.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class McpOverviewTests extends McpTestBase {

	@Test
	void anEmptyWorkspaceSaysWhatIsStillToSetUp() throws Exception {
		McpUser user = newUser();

		JsonNode overview = user.call("plannu_overview");

		assertThat(overview.path("today").asText()).matches("\\d{4}-\\d{2}-\\d{2}");
		assertThat(overview.path("workspace").path("role").asText()).isEqualTo("OWNER");
		assertThat(overview.path("accounts").path("count").asInt()).isZero();
		assertThat(overview.path("cards").path("count").asInt()).isZero();
		assertThat(overview.path("planning").path("budget").path("exists").asBoolean(true)).isFalse();
		assertThat(overview.path("planning").path("reserve").path("exists").asBoolean(true)).isFalse();
		assertThat(overview.path("setup").path("onboarding").asText()).isEqualTo("PENDING");
		assertThat(overview.path("investments").path("holdingCount").asInt()).isZero();
		assertThat(overview.path("catalog").path("tagCount").asInt()).isZero();
		assertThat(overview.path("agenda").path("next7DaysCount").asInt()).isZero();
	}

	@Test
	void aSetUpWorkspaceShowsBalancesCardsAndTheMonth() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta", "initialBalanceCents", 100000));
		user.call("cards_save", Map.of("name", "Visa", "limitCents", 200000, "closingDay", 5, "dueDay", 12));
		user.call("tags_save", Map.of("name", "Viagem"));
		user.call("transactions_create", new HashMap<>(Map.of("kind", "EXPENSE", "description", "Pendente", "amountCents", 1000, "date", java.time.LocalDate.now().plusDays(5).toString(), "accountId", account)));

		user.call("budget_save", Map.of("plan", Map.of("totalCents", 300000, "parts", java.util.List.of(
			Map.of("name", "Casa", "icon", "home", "color", "5468dc", "kind", "SPENDING", "amountCents", 100000)))));
		user.call("reserve_save", Map.of("plan", Map.of("targetCents", 1000000, "extraCents", 0, "accountIds", java.util.List.of(), "yieldKind", "NONE",
			"cdiShare", 1.0, "cdiRate", 0.1, "fixedRate", 0.1, "planMode", "MONTHLY", "monthlyCents", 50000),
			"newAccount", Map.of("name", "Reserva", "balanceCents", 200000)));

		JsonNode overview = user.call("plannu_overview");

		assertThat(overview.path("planning").path("budget").path("parts").size()).isEqualTo(1);
		assertThat(overview.path("planning").path("reserve").path("currentFormatted").asText()).isEqualTo("R$ 2.000,00");
		assertThat(overview.path("accounts").path("totalBalanceFormatted").asText()).isEqualTo("R$ 1.000,00");
		assertThat(overview.path("accounts").path("items").get(0).path("name").asText()).isEqualTo("Conta");
		assertThat(overview.path("accounts").path("cardCount").asInt()).isEqualTo(1);
		assertThat(overview.path("cards").path("items").get(0).path("availableFormatted").asText()).isEqualTo("R$ 2.000,00");
		assertThat(overview.path("month").path("billsToPayCount").asInt()).isEqualTo(1);
		assertThat(overview.path("catalog").path("tagCount").asInt()).isEqualTo(1);
	}

	@Test
	void eachPersonSeesOnlyTheirOwnOverview() throws Exception {
		McpUser mine = newUser();
		McpUser theirs = newUser();
		mine.call("accounts_save", Map.of("name", "Minha"));

		assertThat(theirs.call("plannu_overview").path("accounts").path("count").asInt()).isZero();
		assertThat(mine.call("plannu_overview").path("workspace").path("id").asText())
			.isNotEqualTo(theirs.call("plannu_overview").path("workspace").path("id").asText());
	}

}
