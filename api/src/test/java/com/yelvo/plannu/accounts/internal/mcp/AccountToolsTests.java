package com.yelvo.plannu.accounts.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class AccountToolsTests extends McpTestBase {

	@Test
	void createsListsUpdatesArchivesAndDeletesAnAccount() throws Exception {
		McpUser user = newUser();

		JsonNode created = user.call("accounts_save", Map.of("name", "  Nubank  ", "institution", "Nubank", "initialBalanceCents", 123456));
		String id = created.path("id").asText();
		assertThat(created.path("name").asText()).isEqualTo("Nubank");
		assertThat(created.path("kind").asText()).isEqualTo("CHECKING");
		assertThat(created.path("balanceCents").asLong()).isEqualTo(123456);
		assertThat(created.path("balanceFormatted").asText()).isEqualTo("R$ 1.234,56");
		assertThat(created.has("color")).isFalse();

		JsonNode changed = user.call("accounts_save", Map.of("id", id, "kind", "SAVINGS", "includeInTotal", false));
		assertThat(changed.path("name").asText()).isEqualTo("Nubank");
		assertThat(changed.path("institution").asText()).isEqualTo("Nubank");
		assertThat(changed.path("kind").asText()).isEqualTo("SAVINGS");
		assertThat(changed.path("includeInTotal").asBoolean()).isFalse();

		assertThat(user.call("accounts_save", Map.of("id", id, "archived", true)).path("archived").asBoolean()).isTrue();
		assertThat(user.call("accounts_list").size()).isZero();
		assertThat(user.call("accounts_list", Map.of("includeArchived", true)).size()).isEqualTo(1);

		JsonNode refused = user.fail("accounts_delete", Map.of("id", id));
		assertThat(refused.path("status").asInt()).isEqualTo(409);
		assertThat(refused.path("error").asText()).isEqualTo("Esta conta tem lançamentos. Arquive em vez de excluir.");

		String empty = user.id("accounts_save", Map.of("name", "Carteira", "kind", "CASH"));
		assertThat(user.call("accounts_delete", Map.of("id", empty)).path("done").asBoolean()).isTrue();
		assertThat(user.fail("accounts_delete", Map.of("id", empty)).path("status").asInt()).isEqualTo(404);
	}

	@Test
	void validationAnswersWithTheSamePortugueseMessagesAsRest() throws Exception {
		McpUser user = newUser();

		JsonNode error = user.fail("accounts_save", Map.of("name", "   "));

		assertThat(error.path("error").asText()).isEqualTo("Dados inválidos. Confira os campos e tente de novo.");
		assertThat(error.path("errors").get(0).path("field").asText()).isEqualTo("name");
		assertThat(error.path("errors").get(0).path("message").asText()).isEqualTo("Informe o nome da conta.");
	}

	@Test
	void anotherPersonNeverSeesNorTouchesMyAccounts() throws Exception {
		McpUser mine = newUser();
		McpUser theirs = newUser();
		String id = mine.id("accounts_save", Map.of("name", "Minha conta"));

		assertThat(theirs.call("accounts_list").size()).isZero();
		assertThat(theirs.fail("accounts_save", Map.of("id", id, "name", "Roubada")).path("status").asInt()).isEqualTo(404);
		assertThat(theirs.fail("accounts_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
		assertThat(mine.call("accounts_list").get(0).path("name").asText()).isEqualTo("Minha conta");
		assertThat(UUID.fromString(id)).isNotNull();
	}

}
