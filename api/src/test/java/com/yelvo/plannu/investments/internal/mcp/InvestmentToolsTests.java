package com.yelvo.plannu.investments.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class InvestmentToolsTests extends McpTestBase {

	@Test
	void anInvestmentIsCreatedMovedChangedAndDeleted() throws Exception {
		McpUser user = newUser();
		JsonNode account = user.call("investments_accounts_save", Map.of("newAccount", Map.of("name", "Corretora")));
		String accountId = account.path("id").asText();

		Map<String, Object> investment = Map.of("accountId", accountId, "assetClass", "FIXED", "name", "CDB Banco X", "product", "CDB",
			"terms", Map.of("index", "CDI", "rate", 1.1),
			"first", Map.of("kind", "BUY", "date", "2026-01-05", "amountCents", 100000, "side", Map.of("type", "BEFORE")));
		String id = user.call("investments_create", Map.of("investment", investment)).path("id").asText();

		JsonNode portfolio = user.call("investments_list");
		assertThat(portfolio.path("holdings").size()).isEqualTo(1);
		assertThat(portfolio.path("costFormatted").asText()).isEqualTo("R$ 1.000,00");

		String move = user.call("investments_add_move", Map.of("investmentId", id, "move", Map.of("kind", "VALUE", "date", "2026-02-05",
			"amountCents", 101000, "side", Map.of("type", "HERE")))).path("id").asText();
		assertThat(user.call("investments_list").path("holdings").get(0).path("valueCents").asLong()).isGreaterThanOrEqualTo(101000);

		user.call("investments_update", Map.of("id", id, "changes", Map.of("name", "CDB Renomeado", "product", "CDB", "terms", Map.of("index", "CDI", "rate", 1.2))));
		assertThat(user.call("investments_list").path("holdings").get(0).path("name").asText()).isEqualTo("CDB Renomeado");
		user.call("investments_delete_move", Map.of("moveId", move));
		user.call("investments_delete", Map.of("id", id));
		assertThat(user.call("investments_list").path("holdings").size()).isZero();
		assertThat(user.fail("investments_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
	}

	@Test
	void accountsCanBeChosenFromExistingOnesAndTheInputIsChecked() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta de investimento", "kind", "INVESTMENT"));

		assertThat(user.call("investments_accounts_save", Map.of("accountIds", List.of(account))).get(0).path("id").asText()).isEqualTo(account);
		assertThat(user.fail("investments_accounts_save", Map.of()).path("status").asInt()).isEqualTo(400);
		assertThat(user.fail("investments_accounts_save", Map.of("accountIds", List.of(account), "newAccount", Map.of("name", "X"))).path("status").asInt()).isEqualTo(400);
		assertThat(user.fail("investments_create", Map.of("investment", Map.of("accountId", account, "assetClass", "STOCK", "name", " ",
			"first", Map.of("kind", "BUY", "date", "2026-01-05", "amountCents", 1, "side", Map.of("type", "HERE"))))).path("status").asInt()).isGreaterThanOrEqualTo(400);
	}

}
