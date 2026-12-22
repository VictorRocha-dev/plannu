package com.yelvo.plannu.market.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;

/**
 * A provider call can take seconds. Made inside a database transaction it holds a pooled connection the whole time (and
 * the cache write, which has a transaction of its own, needs a second one): a few slow requests starve the pool. The fake
 * provider counts the calls that find a transaction open; every route that reaches the market must leave it at zero.
 */
class NoHttpInTransactionTests extends InvestmentsTestBase {

	private void assertNoneInTransaction() {
		assertThat(market.calls.get()).as("the provider was asked").isPositive();
		assertThat(market.callsInTransaction.get()).as("provider calls made inside a transaction").isZero();
	}

	@Test
	void marketRoutesAskTheProviderWithoutATransaction() throws Exception {
		ApiTestSupport api = user();
		market.b3 = List.of(new MarketAsset("TXA3", "Alpha", QuotedClass.STOCK, 10.0, null, null));
		market.quote(QuotedClass.STOCK, "TXA3", new Quote(10, 9.0, "2026-12-14T15:00:00.000Z"));

		api.call(HttpMethod.GET, "/market/search?class=STOCK&q=txa").andExpect(status().isOk());
		api.call(HttpMethod.GET, "/market/quote?class=STOCK&symbol=TXA3").andExpect(status().isOk());

		assertNoneInTransaction();
	}

	@Test
	void theWatchlistRefreshAsksTheProviderWithoutATransaction() throws Exception {
		ApiTestSupport api = user();
		market.quote(QuotedClass.STOCK, "TXB3", new Quote(10, 9.0, "2026-12-14T15:00:00.000Z"));
		api.call(HttpMethod.POST, "/watchlist", Map.of("assetClass", "STOCK", "symbol", "TXB3", "name", "Beta"))
			.andExpect(status().isCreated());

		api.call(HttpMethod.GET, "/watchlist?refresh=true").andExpect(status().isOk());

		assertNoneInTransaction();
	}

	@Test
	void thePortfolioRefreshAsksTheProviderWithoutATransaction() throws Exception {
		ApiTestSupport api = user();
		invest(api, stock(broker(api), "TXC3", buy("2026-12-01", 300000, 100.0, before())));
		market.quote(QuotedClass.STOCK, "TXC3", new Quote(35.0, 34.0, "2026-12-14T15:00:00.000Z"));

		api.call(HttpMethod.GET, "/investments?refresh=true").andExpect(status().isOk());

		assertNoneInTransaction();
	}

	@Test
	void theB3ImportAsksForTheMissingListWithoutATransaction() throws Exception {
		ApiTestSupport api = user();
		market.b3 = List.of(new MarketAsset("TXD3", "Delta", QuotedClass.STOCK, 10.0, null, null));
		Map<String, Object> row = new java.util.HashMap<>();
		row.put("line", 2);
		row.put("date", "2022-01-10");
		row.put("type", "Compra");
		row.put("direction", "IN");
		row.put("product", "TXD3 - DELTA");
		row.put("institution", "CORRETORA");
		row.put("quantity", 10.0);
		row.put("price", 5.0);
		row.put("totalCents", 5000L);
		Map<String, Object> file = new java.util.HashMap<>();
		file.put("name", "movimentacao.xlsx");
		file.put("layout", "MOVEMENT");
		file.put("rows", List.of(row));
		file.put("positions", List.of());
		file.put("skipped", 0);

		api.call(HttpMethod.POST, "/investments/imports/b3/preview", Map.of("accountId", broker(api), "files", List.of(file)))
			.andExpect(status().isOk());

		assertNoneInTransaction();
	}

}
