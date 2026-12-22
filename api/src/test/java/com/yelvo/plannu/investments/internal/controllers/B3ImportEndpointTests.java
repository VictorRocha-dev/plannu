package com.yelvo.plannu.investments.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/b3-import-server.test.ts: B3 files proposed, imported as one batch through the rules of a typed move,
 * and undone. The sheets are read in the browser: the API receives their rows (synthetic here).
 */
class B3ImportEndpointTests extends InvestmentsTestBase {

	private static final String BROKER = "CORRETORA EXEMPLO S/A";

	private static Map<String, Object> row(int line, String direction, String date, String type, String product, Double quantity,
			Double price, Long totalCents) {
		Map<String, Object> row = new HashMap<>();
		row.put("line", line);
		row.put("date", date);
		row.put("type", type);
		row.put("direction", direction);
		row.put("product", product);
		row.put("institution", BROKER);
		row.put("quantity", quantity);
		row.put("price", price);
		row.put("totalCents", totalCents);
		return row;
	}

	private static Map<String, Object> file(String name, Map<String, Object>... rows) {
		Map<String, Object> file = new HashMap<>();
		file.put("name", name);
		file.put("layout", "MOVEMENT");
		file.put("rows", new ArrayList<>(List.of(rows)));
		file.put("positions", List.of());
		file.put("skipped", 0);
		return file;
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> sample() {
		return file("movimentacao.xlsx",
			row(2, "IN", "2022-01-10", "Transferência - Liquidação", "PETR4 - PETROBRAS", 100.0, 30.0, 300000L),
			row(3, "IN", "2022-02-15", "Dividendo", "PETR4 - PETROBRAS", 100.0, 0.5, 5000L),
			row(4, "IN", "2022-03-01", "Desdobro", "PETR4 - PETROBRAS", 100.0, null, null),
			row(5, "OUT", "2022-04-10", "Transferência - Liquidação", "PETR4 - PETROBRAS", 50.0, 20.0, 100000L),
			row(6, "IN", "2023-01-10", "Compra", "Tesouro Selic 2029", 1.2, 12000.0, 1440000L),
			row(7, "IN", "2023-01-20", "Transferência - Liquidação", "HGLG11 - CSHG LOGISTICA FII", 10.0, 160.0, 160000L),
			row(8, "IN", "2023-02-15", "Rendimento", "HGLG11 - CSHG LOGISTICA FII", 10.0, 1.1, 1100L));
	}

	private static Map<String, Object> body(String account, Map<String, Object> file, List<String> selected) {
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", account);
		body.put("files", List.of(file));
		if (selected != null) {
			body.put("selected", selected);
		}
		return body;
	}

	private JsonNode preview(ApiTestSupport api, String account, Map<String, Object> file) throws Exception {
		return json.readTree(api.call(HttpMethod.POST, "/investments/imports/b3/preview", body(account, file, null)).andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString());
	}

	private static List<String> selectedOf(JsonNode plan) {
		List<String> keys = new ArrayList<>();
		plan.get("selected").forEach(k -> keys.add(k.asText()));
		return keys;
	}

	private JsonNode commit(ApiTestSupport api, String account, Map<String, Object> file) throws Exception {
		return json.readTree(api.call(HttpMethod.POST, "/investments/imports/b3", body(account, file, selectedOf(preview(api, account, file))))
			.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
	}

	private JsonNode holdingOf(ApiTestSupport api, String symbol) throws Exception {
		for (JsonNode h : portfolio(api).get("holdings")) {
			if (symbol.equals(h.get("symbol").asText(null))) {
				return h;
			}
		}
		throw new AssertionError("No holding " + symbol);
	}

	@Test
	void proposesAssetsAndSavesNothing() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);

		JsonNode plan = preview(api, broker, sample());

		assertThat(ids(plan.get("assets"), "key")).containsExactly("HGLG11", "PETR4", "fixed:tesouro selic 2029");
		assertThat(ids(plan.get("assets"), "assetClass")).containsExactly("FII", "STOCK", "FIXED");
		assertThat(plan.get("selected")).hasSize(7);
		assertThat(portfolio(api).get("holdings")).isEmpty();
	}

	@Test
	void refusesAnAccountThatIsNotForInvestments() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Banco");

		api.call(HttpMethod.POST, "/investments/imports/b3/preview", body(checking, sample(), null)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha uma conta de investimentos."));
		api.call(HttpMethod.POST, "/investments/imports/b3/preview", body("1", sample(), null)).andExpect(status().isBadRequest());
	}

	@Test
	void createsTheInvestmentsAndTheMovesAsOneBatchWithPastBuysAsJaInvestido() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);

		JsonNode result = commit(api, broker, sample());

		assertThat(result.get("investments").asInt()).isEqualTo(3);
		assertThat(result.get("moves").asInt()).isEqualTo(6);
		assertThat(result.get("assets").asInt()).isEqualTo(3);
		assertThat(result.get("dividendsCents").asLong()).isEqualTo(6100);
		JsonNode petr = holdingOf(api, "PETR4");
		// The split doubled the 100 bought: 200, 50 sold.
		assertThat(petr.get("quantity").asDouble()).isEqualTo(150);
		assertThat(petr.get("costCents").asLong()).isEqualTo(225000);
		assertThat(petr.get("dividendsCents").asLong()).isEqualTo(5000);
		assertThat(petr.get("realizedCents").asLong()).isEqualTo(100000 - 75000);
		// No transfer: the buys are an adjustment of what the account already had, the proventos are income of the account
		// itself and the sells stay there: the open cost (1.825.000) plus the cash (100.000 + 6.100).
		assertThat(balance(api, broker)).isEqualTo(1_931_100);
	}

	@Test
	void bringsNothingNewTheSecondTime() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		commit(api, broker, sample());

		JsonNode plan = preview(api, broker, sample());

		assertThat(plan.get("selected")).isEmpty();
		int duplicates = 0;
		for (JsonNode asset : plan.get("assets")) {
			for (JsonNode move : asset.get("moves")) {
				if (!"ADJUST".equals(move.get("kind").asText())) {
					assertThat(move.get("duplicate").asText()).isEqualTo("Já importado antes.");
					duplicates++;
				}
			}
		}
		assertThat(duplicates).isEqualTo(6);
		api.call(HttpMethod.POST, "/investments/imports/b3", body(broker, sample(), List.of())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha pelo menos um movimento para importar."));
	}

	@Test
	void addsToAnInvestmentAlreadyThereAndKeepsItsRules() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2024-01-10", 30000, 10.0, before())));
		Map<String, Object> file = file("m.xlsx",
			row(2, "IN", "2024-02-10", "Transferência - Liquidação", "PETR4 - PETROBRAS", 5.0, 30.0, 15000L),
			row(3, "OUT", "2024-03-10", "Transferência - Liquidação", "PETR4 - PETROBRAS", 15.0, 40.0, 60000L));

		JsonNode result = commit(api, broker, file);

		assertThat(result.get("investments").asInt()).isZero();
		JsonNode petr = holding(api, id);
		assertThat(petr.get("quantity").asDouble()).isZero();
		assertThat(petr.get("closed").asBoolean()).isTrue();
	}

	@Test
	void stopsEverythingWhenAChosenRowDoesNotAddUp() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		JsonNode plan = preview(api, broker, sample());
		String buy = null;
		for (JsonNode asset : plan.get("assets")) {
			if (asset.get("key").asText().equals("PETR4")) {
				for (JsonNode move : asset.get("moves")) {
					if (move.get("kind").asText().equals("BUY")) {
						buy = move.get("key").asText();
					}
				}
			}
		}
		List<String> selected = selectedOf(plan);
		selected.remove(buy);

		api.call(HttpMethod.POST, "/investments/imports/b3", body(broker, sample(), selected)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("PETR4: ")));
		assertThat(portfolio(api).get("holdings")).isEmpty();
	}

	@Test
	void ignoresKeysThatAreNotInTheFilesAndRefusesABadSelection() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);

		api.call(HttpMethod.POST, "/investments/imports/b3", body(broker, sample(), List.of("nope"))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha pelo menos um movimento para importar."));
		Map<String, Object> bad = body(broker, sample(), null);
		bad.put("selected", "x");
		api.call(HttpMethod.POST, "/investments/imports/b3", bad).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Seleção inválida."));
		bad.put("selected", List.of("k".repeat(65)));
		api.call(HttpMethod.POST, "/investments/imports/b3", bad).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Seleção inválida."));
	}

	@Test
	void undoPutsEverythingBackAsItWas() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		JsonNode result = commit(api, broker, sample());

		JsonNode undone = json.readTree(api.call(HttpMethod.DELETE, "/investments/imports/" + result.get("batchId").asText())
			.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());

		assertThat(undone.get("moves").asInt()).isEqualTo(6);
		assertThat(undone.get("investments").asInt()).isEqualTo(3);
		assertThat(portfolio(api).get("holdings")).isEmpty();
		assertThat(balance(api, broker)).isZero();
		api.call(HttpMethod.DELETE, "/investments/imports/" + result.get("batchId").asText()).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Importação não encontrada."));
	}

	@Test
	void undoKeepsAnInvestmentThatHadMovesBeforeTheImport() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2021-01-10", 30000, 10.0, before())));
		JsonNode result = commit(api, broker, file("m.xlsx",
			row(2, "IN", "2024-02-10", "Transferência - Liquidação", "PETR4 - PETROBRAS", 5.0, 30.0, 15000L)));

		JsonNode undone = json.readTree(api.call(HttpMethod.DELETE, "/investments/imports/" + result.get("batchId").asText())
			.andReturn().getResponse().getContentAsString());

		assertThat(undone.get("moves").asInt()).isEqualTo(1);
		assertThat(undone.get("investments").asInt()).isZero();
		assertThat(holding(api, id).get("quantity").asDouble()).isEqualTo(10);
	}

	@Test
	void undoIsRefusedWhenALaterSellDependsOnTheImportedBuysOrLaterMovesWouldHaveNoBuy() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		JsonNode result = commit(api, broker, sample());
		String hglg = holdingOf(api, "HGLG11").get("id").asText();
		addMove(api, hglg, sell("2024-05-10", 90000, 5.0, here()));

		api.call(HttpMethod.DELETE, "/investments/imports/" + result.get("batchId").asText()).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("Exclua antes a venda de HGLG11 de 10/05/2024")));

		ApiTestSupport second = user();
		String otherBroker = broker(second);
		JsonNode other = commit(second, otherBroker, sample());
		String otherHglg = holdingOf(second, "HGLG11").get("id").asText();
		addMove(second, otherHglg, dividend("2024-05-10", 1000, here()));
		second.call(HttpMethod.DELETE, "/investments/imports/" + other.get("batchId").asText()).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.startsWith("HGLG11 tem movimentos registrados depois")));
	}

	@Test
	void splitsImportedAgainDoNotAskForAManualFixWhenTheirTradesWereAlreadyImported() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		commit(api, broker, sample());

		JsonNode plan = preview(api, broker, sample());

		for (JsonNode asset : plan.get("assets")) {
			if (asset.get("key").asText().equals("PETR4")) {
				for (JsonNode move : asset.get("moves")) {
					if (move.get("kind").asText().equals("ADJUST")) {
						assertThat(move.get("duplicate").asText()).isEqualTo("Já considerado na importação anterior.");
					}
				}
			}
			assertThat(asset.get("blocked").size()).isZero();
		}
	}

	@Test
	void refusesFilesThatAreNotWhatTheBrowserSends() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		Map<String, Object> future = sample();
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> rows = (List<Map<String, Object>>) future.get("rows");
		rows.get(0).put("date", "2999-01-01");
		Map<String, Object> noFiles = new HashMap<>();
		noFiles.put("accountId", broker);
		noFiles.put("files", List.of());

		api.call(HttpMethod.POST, "/investments/imports/b3/preview", body(broker, future, null)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Há uma data inválida ou no futuro no arquivo."));
		api.call(HttpMethod.POST, "/investments/imports/b3/preview", noFiles).andExpect(status().isBadRequest());
		api.call(HttpMethod.POST, "/investments/imports/b3/preview", "not json").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Arquivo inválido. Envie de novo."));
		api.call(HttpMethod.POST, "/investments/imports/b3/preview", "[1]").andExpect(status().isBadRequest());
	}

	@Test
	void capsTheSizeOfTheBodyAndTheNumberOfRows() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		byte[] huge = new byte[B3ImportController.MAX_BYTES + 1];
		java.util.Arrays.fill(huge, (byte) ' ');

		api.perform(post("/investments/imports/b3/preview").contentType(MediaType.APPLICATION_JSON).content(huge))
			.andExpect(status().isPayloadTooLarge())
			.andExpect(jsonPath("$.detail").value("Os arquivos passam de 16 MB. Baixe um período menor."));

		Map<String, Object> many = sample();
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> rows = (List<Map<String, Object>>) many.get("rows");
		Map<String, Object> one = rows.get(0);
		rows.clear();
		for (int i = 0; i < 10_001; i++) {
			rows.add(one);
		}
		Map<String, Object> twice = body(broker, many, null);
		twice.put("files", List.of(many, many));
		api.call(HttpMethod.POST, "/investments/imports/b3/preview", twice).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("São mais de 20.000 linhas. Baixe um período menor."));
	}

	@Test
	void theBiggestImportTheRowLimitAllowsFitsInTheByteLimitWithRoom() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		// 20,000 rows is the most B3Wire takes; these carry long, realistic values for every field.
		Map<String, Object> file = file("movimentacao-2018-2026-corretora-com-nome-longo.xlsx");
		@SuppressWarnings("unchecked")
		List<Map<String, Object>> rows = (List<Map<String, Object>>) file.get("rows");
		for (int i = 0; i < 20_000; i++) {
			Map<String, Object> row = row(i + 2, "IN", "2022-01-" + String.format("%02d", i % 28 + 1), "Transferência - Liquidação",
				"ITUB4 - ITAU UNIBANCO HOLDING S.A. - PREFERENCIAL NOMINATIVA", 1234.5, 30.5678, 3_765_432L);
			row.put("institution", "INTER DISTRIBUIDORA DE TITULOS E VALORES MOBILIARIOS LTDA");
			row.put("market", "Mercado à Vista");
			rows.add(row);
		}
		byte[] body = json.writeValueAsBytes(body(broker, file, null));

		// Room to spare, so a person is stopped by the 20,000 rows and never by the bytes...
		assertThat(body.length).isGreaterThan(5 * 1024 * 1024).isLessThan(B3ImportController.MAX_BYTES * 2 / 3);
		api.perform(post("/investments/imports/b3/preview").contentType(MediaType.APPLICATION_JSON).content(body))
			.andExpect(status().isOk());
		// ... while a body of more than any valid import is refused before it is parsed.
		api.perform(post("/investments/imports/b3/preview").contentType(MediaType.APPLICATION_JSON)
			.content(new byte[B3ImportController.MAX_BYTES + 1])).andExpect(status().isPayloadTooLarge());
	}

	@Test
	void doesNotShowOrTouchTheImportsOfAnotherWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String broker = broker(owner);
		JsonNode result = commit(owner, broker, sample());

		stranger.call(HttpMethod.DELETE, "/investments/imports/" + result.get("batchId").asText()).andExpect(status().isNotFound());
		stranger.call(HttpMethod.DELETE, "/investments/imports/" + UUID.randomUUID()).andExpect(status().isNotFound());
		stranger.call(HttpMethod.POST, "/investments/imports/b3/preview", body(broker, sample(), null)).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha uma conta de investimentos."));
		assertThat(portfolio(owner).get("holdings")).hasSize(3);
	}

}
