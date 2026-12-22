package com.yelvo.plannu.investments.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/watchlist.test.ts: favorites, their folders and the prices they are read with.
 */
class WatchlistEndpointTests extends InvestmentsTestBase {

	private static Map<String, Object> favorite(String assetClass, String symbol, String name) {
		return Map.of("assetClass", assetClass, "symbol", symbol, "name", name);
	}

	private String follow(ApiTestSupport api, String assetClass, String symbol, String name) throws Exception {
		return api.read(api.call(HttpMethod.POST, "/watchlist", favorite(assetClass, symbol, name)), "/id");
	}

	private JsonNode read(ApiTestSupport api, String query) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/watchlist" + query).andReturn().getResponse().getContentAsString());
	}

	@Test
	void givesBackTheFavoriteThatAlreadyExistsAndKeepsApartTheSameCodeOfAnotherClass() throws Exception {
		ApiTestSupport api = user();

		String first = follow(api, "STOCK", "WLA1", "Alpha");
		assertThat(follow(api, "STOCK", "WLA1", "Other name")).isEqualTo(first);
		assertThat(follow(api, "ETF", "WLA1", "Alpha ETF")).isNotEqualTo(first);

		assertThat(read(api, "").get("favorites")).hasSize(2);
	}

	@Test
	void trimsTheNameCutsItAtSixtyLettersAndUsesTheCodeWhenItIsEmpty() throws Exception {
		ApiTestSupport api = user();
		follow(api, "STOCK", "WLB1", "  " + "x".repeat(80) + "  ");
		follow(api, "STOCK", "WLB2", "   ");

		JsonNode favorites = read(api, "").get("favorites");

		assertThat(favorites.get(0).get("name").asText()).isEqualTo("WLB2");
		assertThat(favorites.get(1).get("name").asText()).isEqualTo("x".repeat(60));
	}

	@Test
	void refusesACodeThatIsNotASymbol() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.POST, "/watchlist", favorite("STOCK", "not a symbol", "x")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha um investimento da busca."));
	}

	@Test
	void listsFoldersInTheOrderTheyWereMadeAndRenamesOne() throws Exception {
		ApiTestSupport api = user();
		String tech = api.create("/watchlist/folders", Map.of("name", "Tecnologia"));
		api.create("/watchlist/folders", Map.of("name", "Dividendos"));

		api.call(HttpMethod.PATCH, "/watchlist/folders/" + tech, Map.of("name", "  Tech  ")).andExpect(status().isNoContent());

		assertThat(ids(read(api, "").get("folders"), "name")).containsExactly("Tech", "Dividendos");
	}

	@Test
	void refusesANameThatAnotherFolderHasIgnoringCaseAnEmptyNameAndAFolderThatDoesNotExist() throws Exception {
		ApiTestSupport api = user();
		api.create("/watchlist/folders", Map.of("name", "Dividendos"));
		String other = api.create("/watchlist/folders", Map.of("name", "Outra"));

		api.call(HttpMethod.POST, "/watchlist/folders", Map.of("name", "dividendos")).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Já existe uma pasta com esse nome."));
		api.call(HttpMethod.PATCH, "/watchlist/folders/" + other, Map.of("name", "DIVIDENDOS")).andExpect(status().isConflict());
		api.call(HttpMethod.PATCH, "/watchlist/folders/" + other, Map.of("name", "OUTRA")).andExpect(status().isNoContent());
		api.call(HttpMethod.POST, "/watchlist/folders", Map.of("name", "  ")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Dê um nome à pasta."));
		api.call(HttpMethod.PATCH, "/watchlist/folders/" + UUID.randomUUID(), Map.of("name", "Nova")).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Pasta não encontrada."));
	}

	@Test
	void keepsTheFavoritesWhenAFolderIsDeletedAndLeavesTheFoldersWhenAFavoriteIsRemoved() throws Exception {
		ApiTestSupport api = user();
		String favorite = follow(api, "STOCK", "WLC1", "Alpha");
		String one = api.create("/watchlist/folders", Map.of("name", "Um"));
		String two = api.create("/watchlist/folders", Map.of("name", "Dois"));
		api.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of(one, two))).andExpect(status().isNoContent());

		api.call(HttpMethod.DELETE, "/watchlist/folders/" + one).andExpect(status().isNoContent());
		JsonNode afterFolder = read(api, "");
		assertThat(afterFolder.get("favorites")).hasSize(1);
		assertThat(afterFolder.get("favorites").get(0).get("folderIds")).hasSize(1);

		api.call(HttpMethod.DELETE, "/watchlist/" + favorite).andExpect(status().isNoContent());
		JsonNode after = read(api, "");
		assertThat(after.get("favorites")).isEmpty();
		assertThat(after.get("folders")).hasSize(1);
	}

	@Test
	void replacesTheFoldersOfAFavoriteOnceEachAndRefusesWhatDoesNotExist() throws Exception {
		ApiTestSupport api = user();
		String favorite = follow(api, "STOCK", "WLD1", "Alpha");
		String one = api.create("/watchlist/folders", Map.of("name", "Um"));
		String two = api.create("/watchlist/folders", Map.of("name", "Dois"));

		api.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of(one, one, two))).andExpect(status().isNoContent());
		assertThat(read(api, "").get("favorites").get(0).get("folderIds")).hasSize(2);
		api.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of(two))).andExpect(status().isNoContent());
		assertThat(read(api, "").get("favorites").get(0).get("folderIds")).hasSize(1);

		api.call(HttpMethod.PUT, "/watchlist/" + UUID.randomUUID() + "/folders", Map.of("folderIds", List.of(one))).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Favorito não encontrado."));
		api.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of(one, UUID.randomUUID().toString())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Pasta não encontrada."));
		assertThat(read(api, "").get("favorites").get(0).get("folderIds")).hasSize(1);
	}

	@Test
	void isEmptyAtFirstGivesTheNewestFirstWithThePricesStoredAndAsksNothingWithRefreshOff() throws Exception {
		ApiTestSupport api = user();
		assertThat(read(api, "").get("favorites")).isEmpty();
		assertThat(read(api, "").get("folders")).isEmpty();

		follow(api, "STOCK", "WLE1", "Alpha");
		follow(api, "STOCK", "WLE2", "Beta");
		market.quote(QuotedClass.STOCK, "WLE1", new Quote(10.0, 9.0, "2026-12-14T15:00:00.000Z"));
		int calls = market.calls.get();

		JsonNode quiet = read(api, "").get("favorites");
		assertThat(market.calls.get()).isEqualTo(calls);
		assertThat(ids(quiet, "symbol")).containsExactly("WLE2", "WLE1");
		assertThat(quiet.get(1).get("quote").isNull()).isTrue();

		JsonNode fresh = read(api, "?refresh=true").get("favorites");
		assertThat(market.calls.get()).isGreaterThan(calls);
		assertThat(fresh.get(1).get("quote").get("price").asDouble()).isEqualTo(10.0);
		assertThat(fresh.get(1).get("stale").asBoolean()).isFalse();
		assertThat(fresh.get(0).get("quote").isNull()).isTrue();
	}

	@Test
	void doesNotShowOrTouchTheFavoritesOfAnotherWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String favorite = follow(owner, "STOCK", "WLF1", "Alpha");
		String folder = owner.create("/watchlist/folders", Map.of("name", "Minha"));

		assertThat(read(stranger, "").get("favorites")).isEmpty();
		assertThat(read(stranger, "").get("folders")).isEmpty();
		stranger.call(HttpMethod.PUT, "/watchlist/" + favorite + "/folders", Map.of("folderIds", List.of())).andExpect(status().isNotFound());
		stranger.call(HttpMethod.PATCH, "/watchlist/folders/" + folder, Map.of("name", "Roubada")).andExpect(status().isNotFound());
		assertThat(follow(stranger, "STOCK", "WLF1", "Alpha")).isNotEqualTo(favorite);
		stranger.call(HttpMethod.POST, "/watchlist/folders", Map.of("name", "Minha")).andExpect(status().isCreated());
		assertThat(read(owner, "").get("folders").get(0).get("name").asText()).isEqualTo("Minha");
	}

}
