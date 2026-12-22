package com.yelvo.plannu.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.time.Duration;
import java.time.LocalDate;
import tools.jackson.databind.JsonNode;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcOperations;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * What the Claude Security scan of 2026-12-15 found in the old server, over HTTP on the API: far-future dates, work that grows
 * with what a person sends, and memory and tables that grow with what a person types. Each case runs against a clock or a count.
 */
class ScaleEndpointTests extends InvestmentsTestBase {

	private static final Duration LIMIT = Duration.ofSeconds(5);

	@Autowired
	private JdbcOperations jdbc;

	@Autowired
	private com.yelvo.plannu.market.internal.services.MarketService marketService;

	// ---- F1, F5, F11, F21: far dates

	@Test
	void reportsAndDailyBalancesForTheLastMonthOfYear9999AnswerQuickly() throws Exception {
		ApiTestSupport api = user();
		for (String period : List.of("DAILY", "WEEKLY", "MONTHLY", "CUMULATIVE")) {
			assertTimeoutPreemptively(LIMIT, () -> api.call(HttpMethod.GET, "/reports/cash-flow?month=9999-12&period=" + period)
				.andExpect(status().is(org.hamcrest.Matchers.either(org.hamcrest.Matchers.is(200)).or(org.hamcrest.Matchers.is(400)))));
		}
		assertTimeoutPreemptively(LIMIT, () -> api.call(HttpMethod.GET, "/transactions/daily-balances?start=9999-01-01&end=9999-12-31")
			.andExpect(status().isOk()));
		assertTimeoutPreemptively(LIMIT, () -> api.call(HttpMethod.GET, "/transactions/daily-balances?start=0001-01-01&end=9999-12-31")
			.andExpect(status().isBadRequest()));
	}

	@Test
	void anAppointmentOnAFarDayIsRefusedWithAnErrorAndNeverWithAServerFailure() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> body = new HashMap<>();
		body.put("title", "Far");
		body.put("time", "08:00");
		body.put("recurrence", "WEEKLY");
		for (String date : List.of("+999999999-12-24", "9999-12-31", "-000001-01-01")) {
			body.put("date", date);
			api.call(HttpMethod.POST, "/appointments", body).andExpect(status().isBadRequest());
		}
		api.call(HttpMethod.GET, "/appointments?from=0001-01-01&to=9999-12-31").andExpect(status().isBadRequest());
	}

	@Test
	void aTransactionOnAFarDayIsRefusedWithAnErrorAndNeverWithAServerFailure() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Conta");
		for (String date : List.of("+999999999-12-31", "9999-12-31", "1899-12-31")) {
			api.call(HttpMethod.POST, "/transactions", expense(account, "Far", 100, date)).andExpect(status().isBadRequest());
		}
		String id = tx(api, expense(account, "Near", 100, "2026-12-10"));
		api.call(HttpMethod.PATCH, "/transactions/" + id, Map.of("date", "9999-12-31")).andExpect(status().isBadRequest());
	}

	// ---- F25: installments times tags

	@Test
	void aSeriesTimesItsTagsHasALimitAndAMessage() throws Exception {
		ApiTestSupport api = user();
		String account = account(api, "Conta");
		List<String> tags = new java.util.ArrayList<>();
		for (int i = 0; i < 50; i++) {
			tags.add(api.create("/tags", Map.of("name", "tag" + i)));
		}
		Map<String, Object> body = expense(account, "Parcelado", 100, "2026-12-10");
		body.put("tagIds", tags);
		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 480, "periodicity", "DAILY"));

		api.call(HttpMethod.POST, "/transactions", body).andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.detail").value("Muitas tags para tantas repetições. Use menos tags ou menos repetições."));

		body.put("repeat", Map.of("mode", "INSTALLMENT", "count", 12, "periodicity", "MONTHLY"));
		api.call(HttpMethod.POST, "/transactions", body).andExpect(status().isCreated());
	}

	// ---- F29, F30: caches

	@Test
	@SuppressWarnings("unchecked")
	void searchesForCoinsAreRememberedInMemoryAndNeverAddRowsToTheCacheTable() throws Exception {
		ApiTestSupport api = user();
		market.crypto = List.of(new MarketAsset("ZBT", "Zbitcoin", QuotedClass.CRYPTO, 10.0, null, null));
		long before = jdbc.queryForObject("select count(*) from market_cache", Long.class);

		for (int i = 0; i < 40; i++) {
			api.call(HttpMethod.GET, "/market/search?class=CRYPTO&q=coin" + i).andExpect(status().isOk());
		}
		api.call(HttpMethod.GET, "/market/search?class=CRYPTO&q=coin0").andExpect(status().isOk());

		assertThat(jdbc.queryForObject("select count(*) from market_cache", Long.class)).isEqualTo(before);
		// 40 texts, 40 asks; the repeated one was answered from memory.
		assertThat(market.calls.get()).isEqualTo(40);
	}

	@Test
	@SuppressWarnings("unchecked")
	void theMemoryOfFailuresAndOfSearchesIsBounded() throws Exception {
		ApiTestSupport api = user();
		market.crypto = null;
		for (int i = 0; i < 1_150; i++) {
			api.call(HttpMethod.GET, "/market/search?class=CRYPTO&q=zz" + i);
		}
		Map<String, Long> failures = (Map<String, Long>) ReflectionTestUtils.getField(marketService, "failures");
		assertThat(failures.size()).isLessThanOrEqualTo(1_000);

		market.crypto = List.of(new MarketAsset("ZBT", "Zbitcoin", QuotedClass.CRYPTO, 10.0, null, null));
		failures.clear();
		for (int i = 0; i < 1_150; i++) {
			api.call(HttpMethod.GET, "/market/search?class=CRYPTO&q=yy" + i);
		}
		Map<String, Object> searches = (Map<String, Object>) ReflectionTestUtils.getField(marketService, "searches");
		assertThat(searches.size()).isLessThanOrEqualTo(1_000);
	}

	// ---- F20: the quote refresh

	@Test
	void aVisitRefreshesAtMostFiftyQuotesAndTheNextOneTakesTheRest() throws Exception {
		ApiTestSupport api = user();
		for (int i = 0; i < 60; i++) {
			String symbol = "WQ" + (i + 10);
			market.quote(QuotedClass.STOCK, symbol, new Quote(10.0 + i, 9.0, "2026-12-15"));
			api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", symbol, "name", symbol)).andExpect(status().isCreated());
		}
		market.calls.set(0);

		api.call(HttpMethod.GET, "/watchlist?refresh=true").andExpect(status().isOk());
		assertThat(market.calls.get()).isEqualTo(50);

		api.call(HttpMethod.GET, "/watchlist?refresh=true").andExpect(status().isOk());
		assertThat(market.calls.get()).isEqualTo(60);
	}

	// ---- F18, F9, F19: a long B3 history committed and read

	private static Map<String, Object> liquidation(int line, LocalDate date, String product, double quantity, double price) {
		Map<String, Object> row = new HashMap<>();
		row.put("line", line);
		row.put("date", date.toString());
		row.put("type", "Transferência - Liquidação");
		row.put("direction", "IN");
		row.put("product", product);
		row.put("institution", "CORRETORA EXEMPLO S/A");
		row.put("quantity", quantity);
		row.put("price", price);
		row.put("totalCents", Math.round(quantity * price * 100));
		return row;
	}

	@Test
	void aLongHistoryIsCommittedInOneRequestAndItsEvolutionIsDrawnInSeconds() throws Exception {
		ApiTestSupport api = user();
		String broker = broker(api);
		List<Map<String, Object>> rows = new java.util.ArrayList<>();
		LocalDate day = LocalDate.of(2005, 1, 3);
		for (int i = 0; i < 1_200; i++) {
			day = day.plusDays(3);
			rows.add(liquidation(i + 2, day, "Tesouro Selic 2029", 1, 100.0));
		}
		Map<String, Object> file = new HashMap<>();
		file.put("name", "movimentacao.xlsx");
		file.put("layout", "MOVEMENT");
		file.put("rows", rows);
		file.put("positions", List.of());
		file.put("skipped", 0);
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", broker);
		body.put("files", List.of(file));
		JsonNode plan = json.readTree(api.call(HttpMethod.POST, "/investments/imports/b3/preview", body).andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString());
		body.put("selected", java.util.stream.StreamSupport.stream(plan.get("selected").spliterator(), false).map(JsonNode::asText).toList());

		assertTimeoutPreemptively(Duration.ofSeconds(90), () -> api.call(HttpMethod.POST, "/investments/imports/b3", body).andExpect(status().isCreated()));
		assertTimeoutPreemptively(Duration.ofSeconds(15), () -> api.call(HttpMethod.GET, "/investments/evolution?range=max").andExpect(status().isOk()));
		assertTimeoutPreemptively(Duration.ofSeconds(15), () -> api.call(HttpMethod.GET, "/investments").andExpect(status().isOk()));
	}

}
