package com.yelvo.plannu.demo.internal.services;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.demo.internal.DemoTestBase;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import java.time.Duration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;

/**
 * A visitor of the demo never makes the market call a provider: not for a price, a search, a list or a history, whatever
 * the clock says. What the daily refresh stored is what it reads, as fresh.
 */
class DemoMarketTests extends DemoTestBase {

	@Autowired
	private DemoRefreshJob job;

	/** The refresh that starts with the server warms the market too: let it finish before counting calls. */
	@BeforeEach
	void startRefreshIsDone() throws Exception {
		job.awaitStart();
		market.calls.set(0);
	}

	@Test
	void withNothingStoredTheDemoAsksNobodyAndAnswersThatItIsOff() throws Exception {
		market.quote(QuotedClass.CRYPTO, "BTC", new Quote(350_000.0, 349_000.0, "2026-12-14T15:00:00.000Z"));

		asDemo(HttpMethod.GET, "/market/quote?class=CRYPTO&symbol=BTC").andExpect(status().isServiceUnavailable());
		asDemo(HttpMethod.GET, "/market/search?class=CRYPTO&q=anything").andExpect(status().isServiceUnavailable());
		asDemo(HttpMethod.GET, "/market/list?class=STOCK&q=").andExpect(status().isServiceUnavailable());
		asDemo(HttpMethod.GET, "/market/history?class=CRYPTO&symbol=BTC&range=1y").andExpect(status().isServiceUnavailable());
		asDemo(HttpMethod.GET, "/investments?refresh=true").andExpect(status().isOk());
		asDemo(HttpMethod.GET, "/investments/evolution?range=1y").andExpect(status().is(org.hamcrest.Matchers.lessThan(500)));

		assertThat(market.calls.get()).isZero();
	}

	@Test
	void whatWasStoredIsServedAsFreshForeverToTheDemoButAPersonGetsItRefreshed() throws Exception {
		market.quote(QuotedClass.CRYPTO, "BTC", new Quote(350_000.0, 349_000.0, "2026-12-14T15:00:00.000Z"));
		ApiTestSupport person = user();
		person.call(HttpMethod.GET, "/market/quote?class=CRYPTO&symbol=BTC").andExpect(status().isOk());
		int stored = market.calls.get();
		advance(Duration.ofHours(30));

		asDemo(HttpMethod.GET, "/market/quote?class=CRYPTO&symbol=BTC").andExpect(status().isOk())
			.andExpect(jsonPath("$.stale").value(false)).andExpect(jsonPath("$.quote.price").value(350_000.0));
		assertThat(market.calls.get()).isEqualTo(stored);

		person.call(HttpMethod.GET, "/market/quote?class=CRYPTO&symbol=BTC").andExpect(status().isOk());
		assertThat(market.calls.get()).isGreaterThan(stored);
	}

}
