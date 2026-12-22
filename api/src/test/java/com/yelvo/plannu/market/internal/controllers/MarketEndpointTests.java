package com.yelvo.plannu.market.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.PricePoint;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * The market routes with the fake provider: what the screens that search, scroll and open a paper get, and the answer when the
 * provider is down. Port of the store describes of web/test/market.test.ts. The cache is global and lives for the whole run: each
 * test follows its own symbols, and the tests that need an empty list or a failing provider use calls nothing else uses.
 */
class MarketEndpointTests extends InvestmentsTestBase {

	private static MarketAsset asset(String symbol, String name, QuotedClass assetClass) {
		return new MarketAsset(symbol, name, assetClass, 10.0, null, null);
	}

	private List<String> symbols(JsonNode assets) {
		List<String> out = new ArrayList<>();
		assets.forEach(a -> out.add(a.get("symbol").asText()));
		return out;
	}

	private JsonNode get(ApiTestSupport api, String path) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, path).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
	}

	// ---- search and list

	@Test
	void searchesTheExactCodeFirstThenCodesNamesThatStartWithItAndNamesThatHaveIt() throws Exception {
		ApiTestSupport api = user();
		market.b3 = List.of(asset("ABCD3", "Banco Vale do Sul", QuotedClass.STOCK), asset("EFGH3", "Vale Mais", QuotedClass.STOCK),
			asset("VALE5", "Pref", QuotedClass.STOCK), asset("VALE3", "Ord", QuotedClass.STOCK), asset("XVAL3", "Nothing", QuotedClass.STOCK),
			asset("ZZZZ3", "Other", QuotedClass.STOCK), asset("HGLG11", "Log", QuotedClass.FII), asset("ITSA4", "Itaúsa PN", QuotedClass.STOCK));

		assertThat(symbols(get(api, "/market/search?class=STOCK&q=vale3").get("assets"))).containsExactly("VALE3");
		assertThat(symbols(get(api, "/market/search?class=stock&q= VALE ").get("assets"))).containsExactly("VALE5", "VALE3", "EFGH3", "ABCD3");
		assertThat(symbols(get(api, "/market/search?class=STOCK&q=val").get("assets"))).containsExactly("VALE5", "VALE3", "EFGH3", "ABCD3", "XVAL3");
		assertThat(symbols(get(api, "/market/search?class=STOCK&q=nope").get("assets"))).isEmpty();
		assertThat(symbols(get(api, "/market/search?class=STOCK&q=itausa").get("assets"))).containsExactly("ITSA4");
		assertThat(symbols(get(api, "/market/search?class=FII&q=log").get("assets"))).containsExactly("HGLG11");
		// The list was asked for once.
		assertThat(market.calls.get()).isEqualTo(1);
	}

	@Test
	void stopsAtTwentyAndAsksForCoinsByTheTextOnceForEachAndNotForAnEmptyOne() throws Exception {
		ApiTestSupport api = user();
		List<MarketAsset> many = IntStream.range(0, 30).mapToObj(i -> asset("MNY" + (i + 10) + "3", "Many", QuotedClass.STOCK)).toList();
		market.b3 = many;
		assertThat(get(api, "/market/search?class=STOCK&q=many").get("assets")).hasSize(20);

		market.crypto = List.of(asset("ZBT", "Zbitcoin", QuotedClass.CRYPTO));
		int before = market.calls.get();
		assertThat(symbols(get(api, "/market/search?class=CRYPTO&q=  ").get("assets"))).isEmpty();
		assertThat(market.calls.get()).isEqualTo(before);
		assertThat(symbols(get(api, "/market/search?class=CRYPTO&q=Zbitcóin").get("assets"))).containsExactly("ZBT");
		assertThat(symbols(get(api, "/market/search?class=CRYPTO&q=zbitcoin ").get("assets"))).containsExactly("ZBT");
		assertThat(market.calls.get()).isEqualTo(before + 1);
	}

	@Test
	void pagesThroughThePapersOfAClassInTheOrderOfTheList() throws Exception {
		ApiTestSupport api = user();
		market.b3 = List.of(asset("PGA13", "Stock 0", QuotedClass.STOCK), asset("PGF11", "Patria Log", QuotedClass.FII),
			asset("PGA23", "Stock 1", QuotedClass.STOCK), asset("PGA33", "Stock 2", QuotedClass.STOCK), asset("PGA43", "Stock 3", QuotedClass.STOCK),
			asset("PGE11", "Ishares Bova", QuotedClass.ETF), asset("PGA53", "Stock 4", QuotedClass.STOCK));

		JsonNode first = get(api, "/market/list?class=STOCK&offset=0&limit=2");
		assertThat(symbols(first.get("assets"))).containsExactly("PGA13", "PGA23");
		assertThat(first.get("total").asInt()).isEqualTo(5);
		assertThat(symbols(get(api, "/market/list?class=STOCK&offset=4&limit=2").get("assets"))).containsExactly("PGA53");
		JsonNode past = get(api, "/market/list?class=STOCK&offset=10&limit=2");
		assertThat(past.get("assets")).isEmpty();
		assertThat(past.get("total").asInt()).isEqualTo(5);
		assertThat(symbols(get(api, "/market/list?class=FII").get("assets"))).containsExactly("PGF11");
		JsonNode filtered = get(api, "/market/list?class=STOCK&q=stock 3");
		assertThat(symbols(filtered.get("assets"))).containsExactly("PGA43");
		assertThat(filtered.get("total").asInt()).isEqualTo(1);
	}

	@Test
	void listsTheLargestCoinsAndFindsOthersByTheText() throws Exception {
		ApiTestSupport api = user();
		market.crypto = List.of(asset("ZZLISTED", "Zz Listed", QuotedClass.CRYPTO));

		JsonNode coins = get(api, "/market/list?class=CRYPTO&limit=100");
		assertThat(symbols(coins.get("assets"))).contains("BTC").doesNotContain("ZZLISTED");
		assertThat(symbols(get(api, "/market/list?class=CRYPTO&q=zzlisted").get("assets"))).containsExactly("ZZLISTED");
		assertThat(symbols(get(api, "/market/list?class=CRYPTO&q=bitcoin").get("assets"))).contains("BTC");
	}

	@Test
	void validatesTheQueryOfSearchAndList() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/market/search?class=NOPE&q=a").andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Tipo inválido."));
		api.call(HttpMethod.GET, "/market/list?class=NOPE").andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value("Pedido inválido."));
		api.call(HttpMethod.GET, "/market/list?class=STOCK&offset=-1").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/list?class=STOCK&limit=0").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/list?class=STOCK&limit=101").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/search").andExpect(status().isBadRequest());
	}

	// ---- quote

	@Test
	void asksTheMarketForAQuoteAndKeepsTheAnswer() throws Exception {
		ApiTestSupport api = user();
		market.quote(QuotedClass.STOCK, "QUOT3", new Quote(31, 30.0, "2026-12-14T15:00:00.000Z"));

		JsonNode first = get(api, "/market/quote?class=STOCK&symbol=QUOT3");
		int calls = market.calls.get();
		JsonNode second = get(api, "/market/quote?class=stock&symbol=QUOT3");

		assertThat(first.get("quote").get("price").asDouble()).isEqualTo(31.0);
		assertThat(first.get("quote").get("previous").asDouble()).isEqualTo(30.0);
		assertThat(first.get("stale").asBoolean()).isFalse();
		assertThat(second.get("quote").get("price").asDouble()).isEqualTo(31.0);
		assertThat(market.calls.get()).isEqualTo(calls);
	}

	@Test
	void answers503WhenTheMarketFailsAndNothingIsStored() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=NOQT3").andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("O preço está fora do ar agora. Tente de novo em instantes."));
		api.call(HttpMethod.GET, "/market/history?class=STOCK&symbol=NOHS3&range=1m").andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("O histórico está fora do ar agora. Tente de novo em instantes."));
	}

	@Test
	void answers503WhenTheListNeverCame() throws Exception {
		ApiTestSupport api = user();
		market.b3 = null;

		api.call(HttpMethod.GET, "/market/search?class=STOCK&q=nolist").andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("A busca está fora do ar agora. Tente de novo em instantes."));
		api.call(HttpMethod.GET, "/market/list?class=BDR").andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.detail").value("A lista está fora do ar agora. Tente de novo em instantes."));
	}

	@Test
	void givesTheCloseOfTheDayAskedTheLastBeforeAWeekendAndNothingBeforeTheHistoryStarts() throws Exception {
		ApiTestSupport api = user();
		market.history(QuotedClass.STOCK, "CLOS3", new History(List.of(new PricePoint("2026-11-19", 30), new PricePoint("2026-11-23", 31),
			new PricePoint("2026-12-11", 39), new PricePoint("2026-12-14", 40)), List.of()));
		market.quote(QuotedClass.STOCK, "CLOS3", new Quote(40, 39.0, "2026-12-14T15:00:00.000Z"));

		JsonNode holiday = get(api, "/market/quote?class=STOCK&symbol=CLOS3&date=2026-11-20");
		assertThat(holiday.get("close").get("date").asText()).isEqualTo("2026-11-19");
		assertThat(holiday.get("close").get("price").asDouble()).isEqualTo(30.0);
		JsonNode weekend = get(api, "/market/quote?class=STOCK&symbol=CLOS3&date=2026-12-13");
		assertThat(weekend.get("close").get("date").asText()).isEqualTo("2026-12-11");
		assertThat(weekend.get("quote").get("price").asDouble()).isEqualTo(40.0);
		JsonNode before = get(api, "/market/quote?class=STOCK&symbol=CLOS3&date=2026-11-18");
		assertThat(before.get("close").isNull()).isTrue();
		assertThat(before.get("quote").get("price").asDouble()).isEqualTo(40.0);
		// A paper with only the close: the quote failed.
		market.history(QuotedClass.STOCK, "CLOS4", new History(List.of(new PricePoint("2026-12-10", 38)), List.of()));
		JsonNode onlyClose = get(api, "/market/quote?class=STOCK&symbol=CLOS4&date=2026-12-10");
		assertThat(onlyClose.get("quote").isNull()).isTrue();
		assertThat(onlyClose.get("close").get("price").asDouble()).isEqualTo(38.0);
	}

	@Test
	void validatesTheQueryOfQuoteAndHistory() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/market/quote?class=NOPE&symbol=PETR4").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=petr4").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=A B").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=PETR4&date=2026-12-15").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=PETR4&date=yesterday").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/history?class=STOCK&symbol=PETR4&range=2y").andExpect(status().isBadRequest());
		api.call(HttpMethod.GET, "/market/history?class=STOCK&symbol=PETR4").andExpect(status().isBadRequest());
	}

	// ---- history

	@Test
	void keepsTheHistoryOfEachRangeAndAsksAgainForAnotherOne() throws Exception {
		ApiTestSupport api = user();
		market.history(QuotedClass.STOCK, "HIST3", new History(List.of(new PricePoint("2026-12-11", 38)), List.of()));

		JsonNode month = get(api, "/market/history?class=STOCK&symbol=HIST3&range=1m");
		int calls = market.calls.get();
		get(api, "/market/history?class=STOCK&symbol=HIST3&range=1m");
		assertThat(market.calls.get()).isEqualTo(calls);
		get(api, "/market/history?class=STOCK&symbol=HIST3&range=1y");
		assertThat(market.calls.get()).isEqualTo(calls + 1);

		assertThat(month.get("points").get(0).get("date").asText()).isEqualTo("2026-12-11");
		assertThat(month.get("points").get(0).get("price").asDouble()).isEqualTo(38.0);
		assertThat(month.get("dividends")).isEmpty();
	}

	@Test
	void keepsTheIntradayHistoryForFifteenMinutesOnly() throws Exception {
		ApiTestSupport api = user();
		market.history(QuotedClass.STOCK, "INTR3", new History(List.of(new PricePoint("2026-12-14T13:00:00.000Z", 38)), List.of()));
		get(api, "/market/history?class=STOCK&symbol=INTR3&range=1d");
		int calls = market.calls.get();

		get(api, "/market/history?class=STOCK&symbol=INTR3&range=1d");
		assertThat(market.calls.get()).isEqualTo(calls);

		advance(java.time.Duration.ofMinutes(16));
		market.history(QuotedClass.STOCK, "INTR3", new History(List.of(new PricePoint("2026-12-14T13:00:00.000Z", 39)), List.of()));
		JsonNode fresh = get(api, "/market/history?class=STOCK&symbol=INTR3&range=1d");
		assertThat(fresh.get("points").get(0).get("price").asDouble()).isEqualTo(39.0);
		assertThat(market.calls.get()).isEqualTo(calls + 1);
	}

	@Test
	void givesTheOldHistoryWhenTheProviderFailsLater() throws Exception {
		ApiTestSupport api = user();
		market.history(QuotedClass.STOCK, "OLDH3", new History(List.of(new PricePoint("2026-12-11", 38)), List.of()));
		get(api, "/market/history?class=STOCK&symbol=OLDH3&range=1m");

		advance(java.time.Duration.ofHours(7));
		market.histories.clear();

		JsonNode old = get(api, "/market/history?class=STOCK&symbol=OLDH3&range=1m");
		assertThat(old.get("points").get(0).get("price").asDouble()).isEqualTo(38.0);
		api.call(HttpMethod.GET, "/market/history?class=STOCK&symbol=OLDH4&range=1m").andExpect(status().isServiceUnavailable());
	}

	@Test
	void givesTheLastPriceMarkedAsOldWhenTheProviderFailsAndLeavesItAloneForAMinute() throws Exception {
		ApiTestSupport api = user();
		market.quote(QuotedClass.STOCK, "STAL3", new Quote(38, null, "2026-12-14T15:00:00.000Z"));
		get(api, "/market/quote?class=STOCK&symbol=STAL3");

		advance(java.time.Duration.ofHours(1));
		market.quotes.clear();
		JsonNode old = get(api, "/market/quote?class=STOCK&symbol=STAL3");
		assertThat(old.get("quote").get("price").asDouble()).isEqualTo(38.0);
		assertThat(old.get("stale").asBoolean()).isTrue();

		int calls = market.calls.get();
		get(api, "/market/quote?class=STOCK&symbol=STAL3");
		assertThat(market.calls.get()).isEqualTo(calls);
	}

	@Test
	void requiresASession() throws Exception {
		mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/market/search?class=STOCK&q=a"))
			.andExpect(status().isUnauthorized());
	}

}
