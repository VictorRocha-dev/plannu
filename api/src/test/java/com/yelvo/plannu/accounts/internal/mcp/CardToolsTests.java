package com.yelvo.plannu.accounts.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class CardToolsTests extends McpTestBase {

	@Test
	void createsChangesArchivesAndListsACard() throws Exception {
		McpUser user = newUser();
		String account = user.id("accounts_save", Map.of("name", "Conta"));

		JsonNode created = user.call("cards_save", Map.of("name", "Visa", "limitCents", 500000, "closingDay", 10, "dueDay", 17,
			"paymentAccountId", account));
		String id = created.path("id").asText();
		assertThat(created.path("limitFormatted").asText()).isEqualTo("R$ 5.000,00");
		assertThat(created.path("paymentAccountId").asText()).isEqualTo(account);

		JsonNode changed = user.call("cards_save", Map.of("id", id, "limitCents", 800000));
		assertThat(changed.path("name").asText()).isEqualTo("Visa");
		assertThat(changed.path("closingDay").asInt()).isEqualTo(10);
		assertThat(changed.path("limitCents").asLong()).isEqualTo(800000);

		assertThat(user.call("cards_save", Map.of("id", id, "archived", true)).path("archived").asBoolean()).isTrue();
		assertThat(user.call("cards_list").size()).isZero();
		assertThat(user.call("cards_list", Map.of("includeArchived", true)).size()).isEqualTo(1);
	}

	@Test
	void rejectsWhatTheRestApiRejectsWithTheSameMessages() throws Exception {
		McpUser user = newUser();

		JsonNode error = user.fail("cards_save", Map.of("name", "Visa", "limitCents", 100, "closingDay", 40, "dueDay", 10));

		assertThat(error.path("errors").get(0).path("field").asText()).isEqualTo("closingDay");
		assertThat(error.path("errors").get(0).path("message").asText()).isEqualTo("Dias de fechamento e vencimento entre 1 e 31.");
		assertThat(user.fail("cards_save", Map.of("name", "Visa", "limitCents", 100, "closingDay", 5, "dueDay", 10,
			"paymentAccountId", "00000000-0000-0000-0000-000000000001")).path("errors").get(0).path("message").asText())
			.isEqualTo("Conta de pagamento não encontrada.");
		assertThat(user.fail("cards_save", Map.of("id", "00000000-0000-0000-0000-000000000001", "name", "X")).path("status").asInt()).isEqualTo(404);
	}

}
