package com.yelvo.plannu.investments.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.RateSeries;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/investments-server.test.ts: money sides, the investment account, creating, moving, editing and reading
 * the portfolio. Dates are those of the old tests (today is a Monday, 2026-12-14).
 */
class InvestmentEndpointTests extends InvestmentsTestBase {

	private JsonNode list(ApiTestSupport api, String account) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31&accountIds=" + account)
			.andReturn().getResponse().getContentAsString());
	}

	private static String firstMoveOf(JsonNode holding) {
		JsonNode moves = holding.get("moves");
		return moves.get(moves.size() - 1).get("id").asText();
	}

	// ---- money sides

	@Test
	void buysFromAnotherAccountWithATransfer() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);

		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));

		assertThat(balance(api, checking)).isEqualTo(700000);
		assertThat(balance(api, broker)).isEqualTo(300000);
		JsonNode moves = holding(api, id).get("moves");
		assertThat(moves.get(0).get("otherAccount").asText()).isEqualTo("Corrente");
		assertThat(moves.get(0).get("gainCents").isNull()).isTrue();
		JsonNode rows = list(api, broker).get("items");
		assertThat(rows).hasSize(1);
		assertThat(rows.get(0).get("type").asText()).isEqualTo("TRANSFER");
	}

	@Test
	void buysWithTheMoneyAlreadyInTheAccountPostingNothing() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);

		invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, here())));
		invest(api, stock(broker, "VALE3", buy("2026-12-01", 60000, 10.0, from(broker))));

		assertThat(list(api, broker).get("items")).isEmpty();
		assertThat(balance(api, broker)).isZero();
	}

	@Test
	void growsTheAccountByTheCostOfWhatWasInvestedBeforePlannu() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);

		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));

		assertThat(balance(api, broker)).isEqualTo(300000);
		assertThat(balance(api, checking)).isEqualTo(1_000_000);
		assertThat(holding(api, id).get("moves").get(0).get("otherAccount").isNull()).isTrue();
		JsonNode row = list(api, broker).get("items").get(0);
		assertThat(row.get("type").asText()).isEqualTo("ADJUSTMENT");
	}

	@Test
	void sellsToAnotherAccountAndPostsTheGainInTheInvestmentAccount() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));

		addMove(api, id, sell("2026-12-02", 140000, 40.0, from(checking)));

		assertThat(balance(api, checking)).isEqualTo(1_140_000);
		// 300.000 in, 140.000 out, 20.000 of gain: what is left cost 180.000.
		assertThat(balance(api, broker)).isEqualTo(180000);
		JsonNode sold = holding(api, id).get("moves").get(0);
		assertThat(sold.get("kind").asText()).isEqualTo("SELL");
		assertThat(sold.get("gainCents").asLong()).isEqualTo(20000);
		assertThat(sold.get("otherAccount").asText()).isEqualTo("Corrente");
		assertThat(sold.get("costOutCents").asLong()).isEqualTo(120000);
	}

	@Test
	void postsALossAsANegativeAdjustmentAndNothingWhenItBreaksEven() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));

		addMove(api, id, sell("2026-12-02", 100000, 40.0, here()));
		assertThat(balance(api, broker)).isEqualTo(280000);

		addMove(api, id, sell("2026-12-03", 72000, 24.0, here()));
		assertThat(balance(api, broker)).isEqualTo(280000);
	}

	@Test
	void paysDividendsAsIncomeToAnotherAccountOrToTheInvestmentAccount() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));

		addMove(api, id, dividend("2026-12-02", 1500, from(checking)));
		addMove(api, id, dividend("2026-12-03", 700, here()));

		assertThat(balance(api, checking)).isEqualTo(1500);
		assertThat(balance(api, broker)).isEqualTo(300700);
		JsonNode moves = holding(api, id).get("moves");
		assertThat(moves.get(0).get("otherAccount").asText()).isEqualTo("Corretora");
		assertThat(moves.get(1).get("otherAccount").asText()).isEqualTo("Corrente");
		assertThat(portfolio(api).get("dividendsCents").asLong()).isEqualTo(2200);
	}

	@Test
	void postsNothingForAValueInformedByHand() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, fund(broker, buy("2026-12-01", 100000, null, before())));

		addMove(api, id, move("VALUE", "2026-12-10", 120000, null, from(checking)));

		JsonNode h = holding(api, id);
		assertThat(h.get("costCents").asLong()).isEqualTo(100000);
		assertThat(h.get("valueCents").asLong()).isEqualTo(120000);
		assertThat(h.get("resultCents").asLong()).isEqualTo(20000);
		assertThat(h.get("valuedOn").asText()).isEqualTo("2026-12-10");
		assertThat(h.get("priceState").asText()).isEqualTo("LIVE");
		assertThat(balance(api, checking)).isZero();
	}

	// ---- the investment account

	@Test
	void holdsTheOpenCostPlusTheCashLeftThere() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);

		String petr = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));
		String vale = invest(api, stock(broker, "VALE3", buy("2026-12-02", 60000, 10.0, before())));
		addMove(api, petr, sell("2026-12-03", 140000, 40.0, here()));
		addMove(api, vale, sell("2026-12-04", 25000, 5.0, from(checking)));
		addMove(api, petr, dividend("2026-12-07", 1500, here()));
		Map<String, Object> fii = stock(broker, "HGLG11", buy("2026-12-08", 32000, 2.0, here()));
		fii.put("assetClass", "FII");
		invest(api, fii);
		addMove(api, vale, dividend("2026-12-08", 700, from(checking)));
		addMove(api, petr, sell("2026-12-09", 150000, 60.0, from(checking)));

		assertThat(balance(api, broker)).isEqualTo(171500);
		assertThat(balance(api, checking)).isEqualTo(1_000_000 - 300000 + 25000 + 700 + 150000);
		JsonNode p = portfolio(api);
		assertThat(ids(p.get("holdings"), "symbol")).containsExactly("HGLG11", "VALE3", "PETR4");
		assertThat(p.get("costCents").asLong()).isEqualTo(62000);
		assertThat(p.get("dividendsCents").asLong()).isEqualTo(2200);
		JsonNode petrHolding = p.get("holdings").get(2);
		assertThat(petrHolding.get("closed").asBoolean()).isTrue();
		assertThat(petrHolding.get("realizedCents").asLong()).isEqualTo(-10000);
	}

	@Test
	void deletesABuyOnlyAfterTheSellsThatCameLaterAndThenPricesTheNextSellWithoutIt() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));
		String second = addMove(api, id, buy("2026-12-02", 500000, 100.0, from(checking)));
		String sold = addMove(api, id, sell("2026-12-03", 450000, 100.0, here()));
		// Average of R$ 40,00.
		assertThat(holding(api, id).get("moves").get(0).get("gainCents").asLong()).isEqualTo(50000);

		api.call(HttpMethod.DELETE, "/investments/moves/" + second).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Exclua antes o resgate de 03/12/2026, que veio depois."));

		api.call(HttpMethod.DELETE, "/investments/moves/" + sold).andExpect(status().isNoContent());
		api.call(HttpMethod.DELETE, "/investments/moves/" + second).andExpect(status().isNoContent());
		addMove(api, id, sell("2026-12-03", 450000, 100.0, here()));

		// Now the average is R$ 30,00.
		assertThat(holding(api, id).get("moves").get(0).get("gainCents").asLong()).isEqualTo(150000);
		assertThat(balance(api, broker)).isEqualTo(300000 + 150000);
	}

	@Test
	void refusesABuyDatedBeforeTheLatestSellAndKeepsTheGainPosted() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-02", 500000, 100.0, before())));
		addMove(api, id, sell("2026-12-03", 450000, 100.0, here()));
		long kept = balance(api, broker);

		api.call(HttpMethod.POST, "/investments/" + id + "/moves", buy("2026-12-01", 300000, 100.0, before()))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Já existe um resgate em 03/12/2026. Registre a partir dessa data."));
		assertThat(balance(api, broker)).isEqualTo(kept);

		// On the day of the sell it comes after it.
		addMove(api, id, buy("2026-12-03", 300000, 100.0, before()));
		JsonNode h = holding(api, id);
		assertThat(h.get("quantity").asDouble()).isEqualTo(100);
		assertThat(h.get("costCents").asLong()).isEqualTo(300000);
		assertThat(h.get("realizedCents").asLong()).isEqualTo(-50000);
	}

	@Test
	void removesTheTransactionsOfADeletedSell() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		String sold = addMove(api, id, sell("2026-12-03", 140000, 40.0, from(checking)));

		api.call(HttpMethod.DELETE, "/investments/moves/" + sold).andExpect(status().isNoContent());

		assertThat(balance(api, broker)).isEqualTo(300000);
		assertThat(balance(api, checking)).isZero();
	}

	@Test
	void refusesToDeleteTheOnlyBuyAndUnknownMoves() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		String first = firstMoveOf(holding(api, id));

		api.call(HttpMethod.DELETE, "/investments/moves/" + first).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Esta é a única aplicação. Para desfazer, exclua o investimento."));
		addMove(api, id, dividend("2026-12-02", 100, here()));
		api.call(HttpMethod.DELETE, "/investments/moves/" + first).andExpect(status().isConflict());
		api.call(HttpMethod.DELETE, "/investments/moves/" + UUID.randomUUID()).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Movimento não encontrado."));
	}

	@Test
	void keepsEverythingWhenDeletingABuyWouldChangeALaterSellEvenOnTheSameDay() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		String second = addMove(api, id, buy("2026-12-02", 300000, 100.0, from(checking)));
		String first = addMove(api, id, sell("2026-12-03", 150000, 50.0, here()));
		addMove(api, id, sell("2026-12-03", 300000, 100.0, here()));
		String dividendMove = addMove(api, id, dividend("2026-12-02", 100, here()));

		api.call(HttpMethod.DELETE, "/investments/moves/" + second).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Exclua antes o resgate de 03/12/2026, que veio depois."));
		// The same day counts: the second sell was typed after it.
		api.call(HttpMethod.DELETE, "/investments/moves/" + first).andExpect(status().isConflict());
		// A dividend changes no sell.
		api.call(HttpMethod.DELETE, "/investments/moves/" + dividendMove).andExpect(status().isNoContent());
	}

	@Test
	void theTransactionsOfAnInvestmentMoveSayWhichKindOfMoveTheyAre() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));
		addMove(api, id, sell("2026-12-02", 140000, 40.0, from(checking)));
		addMove(api, id, dividend("2026-12-03", 1500, from(checking)));
		tx(api, expense(checking, "Plain", 100, "2026-12-04"));

		JsonNode items = json.readTree(api.call(HttpMethod.GET, "/transactions?start=2026-12-01&end=2026-12-31&accountIds=" + checking)
			.andReturn().getResponse().getContentAsString()).get("items");
		java.util.Set<String> kinds = new java.util.HashSet<>();
		items.forEach(i -> kinds.add(i.get("investmentKind").isNull() ? "none" : i.get("investmentKind").asText()));
		assertThat(kinds).contains("BUY", "SELL", "DIVIDEND", "none");
		items.forEach(i -> assertThat(i.get("reserveKind").isNull()).isTrue());
	}

	@Test
	void fixesTheCostOfASellWhenItIsRegistered() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);
		String id = invest(api, cdb(broker, buy("2026-12-01", 100000, null, from(checking))));
		addMove(api, id, sell("2026-12-11", 50000, null, from(checking)));
		JsonNode move = holding(api, id).get("moves").get(0);
		long costOut = move.get("costOutCents").asLong();
		assertThat(costOut).isEqualTo(Math.round(100000.0 * 50000 / (100000 * Math.pow(1.1365, 8.0 / 252))));
		assertThat(move.get("gainCents").asLong()).isEqualTo(50000 - costOut);

		// The rates published later do not change what the sell took out.
		market.dailyRates.put(RateSeries.CDI, 0.0004);
		api.call(HttpMethod.GET, "/investments?refresh=true").andExpect(status().isOk());
		addMove(api, id, dividend("2026-12-14", 100, here()));

		JsonNode again = holding(api, id);
		assertThat(again.get("moves").get(1).get("costOutCents").asLong()).isEqualTo(costOut);
		assertThat(again.get("costCents").asLong()).isEqualTo(100000 - costOut);
		assertThat(again.get("realizedCents").asLong()).isEqualTo(50000 - costOut);
		assertThat(balance(api, broker)).isEqualTo(again.get("costCents").asLong() + 100);
	}

	@Test
	void goesBackToTheBalancesOfBeforeWhenTheInvestmentIsDeleted() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));
		addMove(api, id, buy("2026-12-02", 10000, 1.0, before()));
		addMove(api, id, sell("2026-12-03", 200000, 50.0, from(checking)));
		addMove(api, id, sell("2026-12-04", 10000, 10.0, here()));
		addMove(api, id, dividend("2026-12-05", 900, from(checking)));
		addMove(api, id, dividend("2026-12-05", 100, here()));

		api.call(HttpMethod.DELETE, "/investments/" + id).andExpect(status().isNoContent());

		assertThat(balance(api, checking)).isEqualTo(1_000_000);
		assertThat(balance(api, broker)).isZero();
		assertThat(portfolio(api).get("holdings")).isEmpty();
		api.call(HttpMethod.DELETE, "/investments/" + id).andExpect(status().isNotFound())
			.andExpect(jsonPath("$.detail").value("Investimento não encontrado."));
	}

	// ---- creating, moving and editing

	@Test
	void addsOneMoreBuyToAPaperAlreadyHeldAndKeepsApartWhatIsDifferent() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String other = broker(api);

		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		assertThat(invest(api, stock(broker, "PETR4", buy("2026-12-02", 30000, 10.0, before())))).isEqualTo(id);
		assertThat(holding(api, id).get("quantity").asDouble()).isEqualTo(110);

		assertThat(invest(api, stock(other, "PETR4", buy("2026-12-02", 30000, 10.0, before())))).isNotEqualTo(id);
		Map<String, Object> etf = stock(broker, "PETR4", buy("2026-12-02", 30000, 10.0, before()));
		etf.put("assetClass", "ETF");
		assertThat(invest(api, etf)).isNotEqualTo(id);
		String one = invest(api, cdb(broker, buy("2026-12-02", 1000, null, before())));
		assertThat(invest(api, cdb(broker, buy("2026-12-02", 1000, null, before())))).isNotEqualTo(one);
	}

	@Test
	void mergesIntoAClosedOneWhichOpensAgain() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		addMove(api, id, sell("2026-12-02", 300000, 100.0, here()));
		assertThat(holding(api, id).get("closed").asBoolean()).isTrue();

		assertThat(invest(api, stock(broker, "PETR4", buy("2026-12-03", 100000, 20.0, before())))).isEqualTo(id);
		assertThat(holding(api, id).get("closed").asBoolean()).isFalse();
	}

	@Test
	void dropsTheSymbolAndTheTermsThatDoNotBelongToTheClass() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		Map<String, Object> body = fund(broker, buy("2026-12-01", 100000, null, before()));
		body.put("symbol", "PETR4");
		body.put("terms", Map.of("index", "CDI", "rate", 1));

		String id = invest(api, body);

		JsonNode h = holding(api, id);
		assertThat(h.get("symbol").isNull()).isTrue();
		assertThat(h.get("terms").isNull()).isTrue();
	}

	@Test
	void refusesInvalidInvestmentsWithTheTextsOfTheWeb() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		String broker = broker(api);

		api.call(HttpMethod.POST, "/investments", stock(checking, "PETR4", buy("2026-12-01", 1000, 1.0, before())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Escolha uma conta de investimentos."));
		api.call(HttpMethod.POST, "/investments", stock(broker, "petr", buy("2026-12-01", 1000, 1.0, before())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Escolha o investimento na busca."));
		api.call(HttpMethod.POST, "/investments", stock(broker, "PETR4", move("DIVIDEND", "2026-12-01", 1000, null, here())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Comece pelo valor investido."));
		Map<String, Object> noName = stock(broker, "PETR4", buy("2026-12-01", 1000, 1.0, before()));
		noName.put("name", " ");
		api.call(HttpMethod.POST, "/investments", noName).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o nome do investimento."));
		Map<String, Object> noTerms = cdb(broker, buy("2026-12-01", 1000, null, before()));
		noTerms.remove("terms");
		api.call(HttpMethod.POST, "/investments", noTerms).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe quanto ele rende."));
		Map<String, Object> bigRate = cdb(broker, buy("2026-12-01", 1000, null, before()));
		bigRate.put("terms", Map.of("index", "CDI", "rate", 6));
		api.call(HttpMethod.POST, "/investments", bigRate).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe um percentual entre 0% e 500%."));
		Map<String, Object> prefixed = cdb(broker, buy("2026-12-01", 1000, null, before()));
		prefixed.put("terms", Map.of("index", "PREFIXED", "rate", 1.5));
		api.call(HttpMethod.POST, "/investments", prefixed).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe uma taxa entre 0% e 100% ao ano."));
		Map<String, Object> late = cdb(broker, buy("2026-12-01", 1000, null, before()));
		late.put("terms", Map.of("index", "CDI", "rate", 1, "maturity", "2026-12-01"));
		api.call(HttpMethod.POST, "/investments", late).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("O vencimento precisa ser depois da data da aplicação."));
	}

	@Test
	void refusesInvalidMovesWithTheTextsOfTheWeb() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		String path = "/investments/" + id + "/moves";

		api.call(HttpMethod.POST, path, buy("2026-12-15", 1000, 1.0, before())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha uma data até hoje."));
		api.call(HttpMethod.POST, path, buy("1994-12-31", 1000, 1.0, before())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha uma data a partir de 1995."));
		api.call(HttpMethod.POST, path, buy("2026-12-02", 0, 1.0, before())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o valor."));
		api.call(HttpMethod.POST, path, buy("2026-12-02", 1000, null, before())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe a quantidade."));
		api.call(HttpMethod.POST, path, move("VALUE", "2026-12-02", 1000, null, here())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Este investimento já acompanha o preço do mercado."));
		api.call(HttpMethod.POST, path, sell("2026-12-02", 1000, 1.0, before())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha para onde vai o dinheiro."));
		api.call(HttpMethod.POST, path, buy("2026-12-02", 1000, 1.0, from(UUID.randomUUID().toString())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		api.call(HttpMethod.POST, path, sell("2026-12-02", 1000, 101.0, here())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("A quantidade é maior do que a que você tinha nessa data."));
		api.call(HttpMethod.POST, "/investments/" + UUID.randomUUID() + "/moves", buy("2026-12-02", 1000, 1.0, before()))
			.andExpect(status().isNotFound()).andExpect(jsonPath("$.detail").value("Investimento não encontrado."));
		String fresh = invest(api, fund(broker, buy("2026-12-01", 100000, null, before())));
		api.call(HttpMethod.POST, "/investments/" + fresh + "/moves", sell("2026-11-30", 1000, null, here()))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Nessa data não havia nada investido para resgatar."));
	}

	@Test
	void sellsEverythingThatIsLeftWhenItCloses() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, fund(broker, buy("2026-12-01", 100000, null, before())));
		Map<String, Object> close = move("SELL", "2026-12-05", 120000, null, here());
		close.put("closes", true);

		addMove(api, id, close);

		JsonNode h = holding(api, id);
		assertThat(h.get("closed").asBoolean()).isTrue();
		assertThat(h.get("realizedCents").asLong()).isEqualTo(20000);
	}

	@Test
	void keepsEightDecimalsOfACoin() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		Map<String, Object> body = stock(broker, "BTC", buy("2026-12-01", 100000, 0.123456789, before()));
		body.put("assetClass", "CRYPTO");

		String id = invest(api, body);

		assertThat(holding(api, id).get("quantity").asDouble()).isEqualTo(0.12345679);
	}

	@Test
	void changesTheNameAndTheYield() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String id = invest(api, cdb(broker, buy("2026-12-01", 100000, null, before())));

		api.call(HttpMethod.PATCH, "/investments/" + id, Map.of("name", " CDB Novo ", "product", "LCI",
			"terms", Map.of("index", "PREFIXED", "rate", 0.12))).andExpect(status().isNoContent());

		JsonNode h = holding(api, id);
		assertThat(h.get("name").asText()).isEqualTo("CDB Novo");
		assertThat(h.get("product").asText()).isEqualTo("LCI");
		assertThat(h.get("terms").get("index").asText()).isEqualTo("PREFIXED");

		api.call(HttpMethod.PATCH, "/investments/" + id, Map.of("name", "", "product", "LCI",
			"terms", Map.of("index", "CDI", "rate", 1))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o nome do investimento."));
		api.call(HttpMethod.PATCH, "/investments/" + UUID.randomUUID(), Map.of("name", "x")).andExpect(status().isNotFound());
	}

	// ---- investment accounts

	@Test
	void opensTheAccountOutOfTheSaldoGeralAndReplacesTheListWithItsRules() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String checking = account(api, "Corrente");
		JsonNode created = json.readTree(api.call(HttpMethod.POST, "/investments/accounts", Map.of("name", "Outra")).andReturn()
			.getResponse().getContentAsString());
		assertThat(created.get("includeInTotal").asBoolean()).isFalse();
		api.call(HttpMethod.POST, "/investments/accounts", Map.of("name", " ")).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Informe o nome da conta."));

		api.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of())).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Escolha pelo menos uma conta."));
		api.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of(UUID.randomUUID().toString())))
			.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Conta não encontrada."));
		api.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of(broker, checking))).andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2));
		// The one that holds investments has to stay.
		invest(api, stock(broker, "PETR4", buy("2026-12-01", 1000, 1.0, before())));
		api.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of(checking))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("A conta Corretora tem investimentos e precisa continuar na lista."));
	}

	@Test
	void keepsTheReserveAndTheInvestmentsApartInBothDirections() throws Exception {
		ApiTestSupport api = user();
		String savings = account(api, "Poupança");
		String broker = broker(api);

		api.call(HttpMethod.PUT, "/reserve", reserve(1000, List.of(broker))).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Esta conta é dos seus investimentos. Escolha outra para a reserva."));
		api.call(HttpMethod.PUT, "/reserve", reserve(1000, List.of(savings))).andExpect(status().isOk());
		api.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of(broker, savings)))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Esta conta é da sua reserva. Escolha outra para os investimentos."));
	}

	@Test
	void isEmptyWithNoAccountAndNoInvestment() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/investments").andExpect(status().isOk()).andExpect(jsonPath("$.accounts.length()").value(0))
			.andExpect(jsonPath("$.holdings.length()").value(0)).andExpect(jsonPath("$.dayCents").isEmpty());
		api.call(HttpMethod.GET, "/investments/evolution").andExpect(status().isNoContent());
	}

	// ---- reading the portfolio

	@Test
	void valuesPapersByThePriceFallsBackToTheCostWithoutOneAndSaysHowOldItIs() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String petr = invest(api, stock(broker, "ITUB4", buy("2026-12-01", 300000, 100.0, before())));
		String vale = invest(api, stock(broker, "VALE3", buy("2026-12-01", 100000, 10.0, before())));
		market.quote(QuotedClass.STOCK, "ITUB4", new Quote(35.0, 34.0, "2026-12-14T15:00:00.000Z"));

		JsonNode first = json.readTree(api.call(HttpMethod.GET, "/investments?refresh=true").andReturn().getResponse()
			.getContentAsString()).get("holdings").get(0);

		assertThat(first.get("id").asText()).isEqualTo(petr);
		assertThat(first.get("valueCents").asLong()).isEqualTo(350000);
		assertThat(first.get("resultCents").asLong()).isEqualTo(50000);
		assertThat(first.get("priceState").asText()).isEqualTo("LIVE");
		assertThat(first.get("previousPrice").asDouble()).isEqualTo(34.0);
		assertThat(first.get("dayCents").asLong()).isEqualTo(10000);
		assertThat(first.get("averagePrice").asDouble()).isEqualTo(30.0);
		JsonNode valeHolding = holding(api, vale);
		assertThat(valeHolding.get("priceState").asText()).isEqualTo("NONE");
		assertThat(valeHolding.get("valueCents").asLong()).isEqualTo(100000);
		assertThat(portfolio(api).get("valueCents").asLong()).isEqualTo(450000);
		assertThat(portfolio(api).get("dayCents").asLong()).isEqualTo(10000);
	}

	@Test
	void neverFailsBecauseOfTheProviders() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		invest(api, cdb(broker, buy("2026-12-01", 100000, null, before())));

		api.call(HttpMethod.GET, "/investments?refresh=true").andExpect(status().isOk()).andExpect(jsonPath("$.holdings.length()").value(2));
	}

	// ---- the transactions of a move

	@Test
	void keepsTheTransactionsOfAMoveBehindItsGuards() throws Exception {
		ApiTestSupport api = user();
		String checking = account(api, "Corrente");
		balanceOf(api, checking, 1_000_000, "2026-11-01");
		String broker = broker(api);
		invest(api, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, from(checking))));
		String linked = list(api, broker).get("items").get(0).get("id").asText();
		String free = tx(api, expense(checking, "Padaria", 1000, "2026-12-03"));
		String message = "Este lançamento veio de Investimentos. Altere ou exclua por lá.";

		api.call(HttpMethod.DELETE, "/transactions/" + linked).andExpect(status().isConflict()).andExpect(jsonPath("$.detail").value(message));
		api.call(HttpMethod.PATCH, "/transactions/" + linked, Map.of("amountCents", 1)).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value(message));
		api.call(HttpMethod.PATCH, "/transactions/" + linked, Map.of("date", "2026-12-02")).andExpect(status().isConflict());
		api.call(HttpMethod.PATCH, "/transactions/" + linked, Map.of("paid", false)).andExpect(status().isConflict());
		api.call(HttpMethod.POST, "/transactions/" + linked + "/duplicates").andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Este lançamento veio de Investimentos. Registre um novo movimento por lá."));
		// Same values and a new description are fine: the form sends every field.
		api.call(HttpMethod.PATCH, "/transactions/" + linked, Map.of("description", "Aplicação minha", "amountCents", 300000,
			"date", "2026-12-01", "paid", true)).andExpect(status().isOk());

		// A selection with some of them changes only the others.
		Map<String, Object> bulk = new HashMap<>();
		bulk.put("ids", List.of(linked, free));
		bulk.put("operation", "DELETE");
		api.call(HttpMethod.POST, "/transactions/bulk", bulk).andExpect(status().isOk()).andExpect(jsonPath("$.processed").value(1));
		assertThat(list(api, broker).get("items")).hasSize(1);
		bulk.put("operation", "UNPAID");
		api.call(HttpMethod.POST, "/transactions/bulk", bulk).andExpect(status().isOk());
		assertThat(list(api, broker).get("items").get(0).get("paid").asBoolean()).isTrue();
	}

	@Test
	void refusesToDeleteAnAccountThatHoldsInvestmentsEvenWithNoTransaction() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		String empty = broker(api);
		invest(api, stock(broker, "PETR4", buy("2026-12-01", 1000, 1.0, here())));

		api.call(HttpMethod.DELETE, "/accounts/" + broker).andExpect(status().isConflict())
			.andExpect(jsonPath("$.detail").value("Esta conta tem investimentos. Arquive em vez de excluir."));
		api.call(HttpMethod.DELETE, "/accounts/" + empty).andExpect(status().isNoContent());
		assertThat(ids(portfolio(api).get("accounts"), "id")).containsExactly(broker);
	}

	// ---- isolation

	@Test
	void doesNotShowOrTouchTheInvestmentsOfAnotherWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		String broker = broker(owner);
		String id = invest(owner, stock(broker, "PETR4", buy("2026-12-01", 300000, 100.0, before())));
		String moveId = addMove(owner, id, dividend("2026-12-02", 100, here()));

		assertThat(portfolio(stranger).get("holdings")).isEmpty();
		assertThat(portfolio(stranger).get("accounts")).isEmpty();
		stranger.call(HttpMethod.POST, "/investments/" + id + "/moves", buy("2026-12-03", 1000, 1.0, before()))
			.andExpect(status().isNotFound());
		stranger.call(HttpMethod.PATCH, "/investments/" + id, Map.of("name", "x")).andExpect(status().isNotFound());
		stranger.call(HttpMethod.DELETE, "/investments/moves/" + moveId).andExpect(status().isNotFound());
		stranger.call(HttpMethod.DELETE, "/investments/" + id).andExpect(status().isNotFound());
		stranger.call(HttpMethod.POST, "/investments", stock(broker, "VALE3", buy("2026-12-01", 1000, 1.0, before())))
			.andExpect(status().isBadRequest());
		stranger.call(HttpMethod.PUT, "/investments/accounts", Map.of("accountIds", List.of(broker))).andExpect(status().isBadRequest());
		assertThat(holding(owner, id).get("name").asText()).isEqualTo("PETR4 name");
	}

}
