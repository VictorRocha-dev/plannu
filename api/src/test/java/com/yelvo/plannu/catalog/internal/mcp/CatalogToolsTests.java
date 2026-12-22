package com.yelvo.plannu.catalog.internal.mcp;

import static org.assertj.core.api.Assertions.assertThat;

import com.yelvo.plannu.mcp.McpTestBase;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

class CatalogToolsTests extends McpTestBase {

	@Test
	void categoriesAreCreatedChangedArchivedAndDeletedWithTheirTransactionsMoved() throws Exception {
		McpUser user = newUser();
		String food = user.id("categories_save", Map.of("name", "Comida", "kind", "EXPENSE"));
		String market = user.id("categories_save", Map.of("name", "Mercado", "kind", "EXPENSE", "parentId", food, "color", "22c55e", "icon", "cart"));
		JsonNode marketRow = find(user.call("categories_list"), market);
		assertThat(marketRow.path("parentId").asText()).isEqualTo(food);
		assertThat(marketRow.path("color").asText()).isEqualTo("22c55e");
		assertThat(find(user.call("categories_list"), food).path("icon").asText()).isEqualTo("other");

		JsonNode renamed = user.call("categories_save", Map.of("id", market, "name", "Supermercado"));
		assertThat(renamed.path("name").asText()).isEqualTo("Supermercado");
		assertThat(renamed.path("icon").asText()).isEqualTo("cart");
		assertThat(user.call("categories_save", Map.of("id", market, "archived", true)).path("archived").asBoolean()).isTrue();
		assertThat(find(user.call("categories_list"), market)).isNull();
		assertThat(find(user.call("categories_list", Map.of("includeArchived", true)), market)).isNotNull();

		String account = user.id("accounts_save", Map.of("name", "Conta"));
		String tx = user.call("transactions_create", Map.of("kind", "EXPENSE", "description", "Feira", "amountCents", 1000,
			"date", "2026-01-10", "accountId", account, "categoryId", market)).path("created").get(0).path("id").asText();
		user.call("categories_delete", Map.of("id", market, "moveToCategoryId", food));
		assertThat(user.call("transactions_list", Map.of("ids", List.of(tx))).path("items").get(0).path("categoryId").asText()).isEqualTo(food);

		user.call("categories_delete", Map.of("id", food));
		assertThat(user.call("transactions_list", Map.of("ids", List.of(tx))).path("items").get(0).has("categoryId")).isFalse();
	}

	@Test
	void categoryErrorsUseThePortugueseMessagesOfTheApi() throws Exception {
		McpUser user = newUser();

		assertThat(user.fail("categories_save", Map.of("name", " ", "kind", "EXPENSE")).path("errors").get(0).path("message").asText())
			.isEqualTo("Informe o nome da categoria.");
		JsonNode system = user.call("categories_list").findParents("systemKey").get(0);
		assertThat(user.fail("categories_delete", Map.of("id", system.path("id").asText())).path("status").asInt()).isEqualTo(409);
	}

	@Test
	void tagsAreCreatedRenamedAndDeleted() throws Exception {
		McpUser user = newUser();
		String id = user.id("tags_save", Map.of("name", "Viagem"));

		assertThat(user.call("tags_save", Map.of("id", id, "name", "Férias")).path("name").asText()).isEqualTo("Férias");
		assertThat(user.call("tags_list").get(0).path("usage").asInt()).isZero();
		assertThat(user.fail("tags_save", Map.of("name", "  ")).path("errors").get(0).path("message").asText()).isEqualTo("Informe o nome da tag.");
		user.call("tags_delete", Map.of("id", id));
		assertThat(user.call("tags_list").size()).isZero();
		assertThat(user.fail("tags_delete", Map.of("id", id)).path("status").asInt()).isEqualTo(404);
	}

	private static JsonNode find(JsonNode list, String id) {
		for (JsonNode row : list) {
			if (row.path("id").asText().equals(id)) {
				return row;
			}
		}
		return null;
	}

}
