package com.yelvo.plannu.investments.internal.controllers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.investments.internal.InvestmentsTestBase;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.PricePoint;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.RateSeries;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Port of web/test/evolution.test.ts. The calendar: 2026-12-14 (today) is a Monday, 2026-12-01 a Tuesday, 2026-12-07 a Monday
 * and 2026-12-11 a Friday. The market cache is shared by the whole run, so each test follows its own symbols.
 */
class EvolutionEndpointTests extends InvestmentsTestBase {

	private static History history(Object... pairs) {
		List<PricePoint> points = new ArrayList<>();
		for (int i = 0; i < pairs.length; i += 2) {
			points.add(new PricePoint((String) pairs[i], ((Number) pairs[i + 1]).doubleValue()));
		}
		return new History(points, List.of());
	}

	private JsonNode evolution(ApiTestSupport api, String range) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/investments/evolution?range=" + range).andExpect(status().isOk()).andReturn().getResponse()
			.getContentAsString());
	}

	/** [moment, value, cost, flow] of each point. */
	private static List<List<Object>> values(JsonNode e) {
		List<List<Object>> out = new ArrayList<>();
		for (JsonNode p : e.get("points")) {
			out.add(List.of(p.get("at").asText(), p.get("valueCents").asLong(), p.get("costCents").asLong(), p.get("flowCents").asLong()));
		}
		return out;
	}

	private static List<Object> at(String moment, long value, long cost, long flow) {
		return List.of(moment, value, cost, flow);
	}

	@Test
	void isEmptyWhileNothingIsInvested() throws Exception {
		ApiTestSupport api = user();

		api.call(HttpMethod.GET, "/investments/evolution?range=1m").andExpect(status().isNoContent());
		assertThat(market.calls.get()).isZero();
	}

	@Test
	void startsAtTheFirstMoveWhenTheRangeIsWiderAndEndsToday() throws Exception {
		ApiTestSupport api = user();
		invest(api, stock(broker(api), "EVOA3", buy("2026-12-01", 100000, 10.0, before())));
		market.history(QuotedClass.STOCK, "EVOA3", history("2026-11-20", 95, "2026-12-01", 100, "2026-12-02", 105, "2026-12-11", 110));

		JsonNode e = evolution(api, "1y");

		assertThat(values(e)).containsExactly(at("2026-12-01", 100000, 100000, 100000), at("2026-12-02", 105000, 100000, 100000),
			at("2026-12-11", 110000, 100000, 100000), at("2026-12-14", 110000, 100000, 100000));
		assertThat(e.get("changeCents").asLong()).isEqualTo(10000);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(0.1, within(1e-12));
		assertThat(e.get("partial").asBoolean()).isFalse();
		assertThat(e.get("since").asText()).isEqualTo("2026-12-01");
		assertThat(e.get("returns")).hasSize(4);
		assertThat(e.get("returns").get(1).asDouble()).isCloseTo(0.05, within(1e-12));
	}

	@Test
	void startsAtTheRangeWhenTheInvestmentIsOlder() throws Exception {
		ApiTestSupport api = user();
		invest(api, stock(broker(api), "EVOB3", buy("2026-01-05", 100000, 10.0, before())));
		// 1m goes back 31 days, to 2026-11-13.
		market.history(QuotedClass.STOCK, "EVOB3", history("2026-11-12", 90, "2026-11-13", 95, "2026-12-11", 100));

		JsonNode e = evolution(api, "1m");

		assertThat(values(e)).containsExactly(at("2026-11-13", 95000, 100000, 100000), at("2026-12-11", 100000, 100000, 100000),
			at("2026-12-14", 100000, 100000, 100000));
		assertThat(e.get("changeCents").asLong()).isEqualTo(5000);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(5000.0 / 95000, within(1e-12));
	}

	@Test
	void doesNotCountABuyInTheMiddleOfTheRangeAsAGain() throws Exception {
		ApiTestSupport api = user();
		String id = invest(api, stock(broker(api), "EVOC3", buy("2026-12-01", 100000, 10.0, before())));
		addMove(api, id, buy("2026-12-02", 105000, 10.0, before()));
		market.history(QuotedClass.STOCK, "EVOC3", history("2026-12-01", 100, "2026-12-02", 105, "2026-12-11", 110));

		JsonNode e = evolution(api, "1m");

		assertThat(values(e)).containsExactly(at("2026-12-01", 100000, 100000, 100000), at("2026-12-02", 210000, 205000, 205000),
			at("2026-12-11", 220000, 205000, 205000), at("2026-12-14", 220000, 205000, 205000));
		// 10 shares from 100 to 110 and 10 from 105 to 110: (220000 - 100000) - (205000 - 100000).
		assertThat(e.get("changeCents").asLong()).isEqualTo(15000);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(15000.0 / 205000, within(1e-12));
	}

	@Test
	void followsWhatIsLeftAfterASellInsideTheRangeAndKeepsTheGainItTook() throws Exception {
		ApiTestSupport api = user();
		String id = invest(api, stock(broker(api), "EVOD3", buy("2026-12-01", 100000, 10.0, before())));
		addMove(api, id, sell("2026-12-02", 52500, 5.0, here()));
		market.history(QuotedClass.STOCK, "EVOD3", history("2026-12-01", 100, "2026-12-02", 105, "2026-12-11", 110));

		JsonNode e = evolution(api, "1m");

		// 52500 taken out of the 100000 put in leaves a flow of 47500.
		assertThat(values(e)).containsExactly(at("2026-12-01", 100000, 100000, 100000), at("2026-12-02", 52500, 50000, 47500),
			at("2026-12-11", 55000, 50000, 47500), at("2026-12-14", 55000, 50000, 47500));
		assertThat(e.get("changeCents").asLong()).isEqualTo(7500);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(0.075, within(1e-12));
	}

	@Test
	void countsAPaperWithNoHistoryByItsCostAndSaysTheLineIsPartial() throws Exception {
		ApiTestSupport api = user();
		String account = broker(api);
		invest(api, stock(account, "EVOE3", buy("2026-12-01", 100000, 10.0, before())));
		invest(api, stock(account, "EVOF3", buy("2026-12-01", 50000, 5.0, before())));
		market.history(QuotedClass.STOCK, "EVOE3", history("2026-12-01", 100, "2026-12-11", 110));

		JsonNode e = evolution(api, "1m");

		assertThat(values(e)).containsExactly(at("2026-12-01", 150000, 150000, 150000), at("2026-12-11", 160000, 150000, 150000),
			at("2026-12-14", 160000, 150000, 150000));
		assertThat(e.get("partial").asBoolean()).isTrue();
		assertThat(e.get("changeCents").asLong()).isEqualTo(10000);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(10000.0 / 150000, within(1e-12));
	}

	@Test
	void isPartialAlsoWhenTheHistoryCameEmpty() throws Exception {
		ApiTestSupport api = user();
		Map<String, Object> coin = stock(broker(api), "EVOBTC", buy("2026-12-01", 100000, 0.5, before()));
		coin.put("assetClass", "CRYPTO");
		invest(api, coin);
		market.history(QuotedClass.CRYPTO, "EVOBTC", history());

		JsonNode e = evolution(api, "1m");

		assertThat(e.get("partial").asBoolean()).isTrue();
		// With no quoted moment, one point a day from the first move to today, all by the cost.
		assertThat(e.get("points")).hasSize(14);
		for (JsonNode p : e.get("points")) {
			assertThat(p.get("valueCents").asLong()).isEqualTo(100000);
			assertThat(p.get("costCents").asLong()).isEqualTo(100000);
			assertThat(p.get("flowCents").asLong()).isEqualTo(100000);
		}
		assertThat(e.get("changeCents").asLong()).isZero();
		assertThat(e.get("changeRatio").asDouble()).isZero();
	}

	@Test
	void growsRendaFixaOnePointADayWithNoHistoryAsked() throws Exception {
		ApiTestSupport api = user();
		market.dailyRates.put(RateSeries.CDI, 0.001);
		invest(api, cdb(broker(api), buy("2026-12-07", 100000, null, before())));

		JsonNode e = evolution(api, "1m");

		List<String> days = new ArrayList<>();
		e.get("points").forEach(p -> days.add(p.get("at").asText()));
		assertThat(days).containsExactly("2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14");
		long last = 0;
		for (JsonNode p : e.get("points")) {
			assertThat(p.get("costCents").asLong()).isEqualTo(100000);
			assertThat(p.get("flowCents").asLong()).isEqualTo(100000);
			assertThat(p.get("valueCents").asLong()).isGreaterThanOrEqualTo(last);
			last = p.get("valueCents").asLong();
		}
		assertThat(e.get("points").get(0).get("valueCents").asLong()).isEqualTo(100000);
		assertThat(last).isGreaterThan(100000);
		assertThat(e.get("changeCents").asLong()).isEqualTo(last - 100000);
		assertThat(e.get("partial").asBoolean()).isFalse();
		JsonNode cdi = e.get("benchmarks").get("cdi");
		assertThat(cdi).hasSize(8);
		assertThat(cdi.get(0).asDouble()).isZero();
		assertThat(cdi.get(7).asDouble()).isGreaterThan(0);
	}

	@Test
	void takesOnePointAWeekOverTheLongRangesWithNoQuotedInvestment() throws Exception {
		ApiTestSupport api = user();
		invest(api, cdb(broker(api), buy("2026-01-05", 100000, null, before())));

		JsonNode e = evolution(api, "5y");

		JsonNode points = e.get("points");
		assertThat(points.get(points.size() - 1).get("at").asText()).isEqualTo("2026-12-14");
		String first = points.get(0).get("at").asText();
		assertThat(first.compareTo("2026-01-05") >= 0 && first.compareTo("2026-01-12") < 0).isTrue();
		for (int i = 1; i < points.size(); i++) {
			assertThat(java.time.LocalDate.parse(points.get(i).get("at").asText()).toEpochDay()
				- java.time.LocalDate.parse(points.get(i - 1).get("at").asText()).toEpochDay()).isEqualTo(7);
		}
	}

	@Test
	void usesTheMomentsOfTheDayOnTheIntradayRangesWithNoPointAddedForToday() throws Exception {
		ApiTestSupport api = user();
		invest(api, stock(broker(api), "EVOG3", buy("2026-12-01", 100000, 10.0, before())));
		market.history(QuotedClass.STOCK, "EVOG3",
			history("2026-12-14T13:00:00.000Z", 100, "2026-12-14T13:05:00.000Z", 101, "2026-12-14T13:10:00.000Z", 99.5));

		JsonNode e = evolution(api, "1d");

		assertThat(values(e)).containsExactly(at("2026-12-14T13:00:00.000Z", 100000, 100000, 100000), at("2026-12-14T13:05:00.000Z", 101000, 100000, 100000),
			at("2026-12-14T13:10:00.000Z", 99500, 100000, 100000));
		assertThat(e.get("changeCents").asLong()).isEqualTo(-500);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(-0.005, within(1e-12));
	}

	@Test
	void joinsTheMomentsOfEveryPaperCountingEachOneFromItsFirstBuyAndComparesWithTheIbovespa() throws Exception {
		ApiTestSupport api = user();
		String account = broker(api);
		invest(api, stock(account, "EVOH3", buy("2026-12-01", 100000, 10.0, before())));
		invest(api, stock(account, "EVOI3", buy("2026-12-10", 50000, 10.0, before())));
		market.history(QuotedClass.STOCK, "EVOH3", history("2026-12-01", 100, "2026-12-11", 110));
		market.history(QuotedClass.STOCK, "EVOI3", history("2026-12-09", 40, "2026-12-10", 50, "2026-12-11", 60));
		// The Ibovespa is cached by range for the whole run: this test is the only one asking 3m.
		market.ibovespa = history("2026-12-01", 100000, "2026-12-09", 101000, "2026-12-14", 110000);

		JsonNode e = evolution(api, "3m");

		assertThat(values(e)).containsExactly(at("2026-12-01", 100000, 100000, 100000), at("2026-12-09", 100000, 100000, 100000),
			at("2026-12-10", 150000, 150000, 150000), at("2026-12-11", 170000, 150000, 150000), at("2026-12-14", 170000, 150000, 150000));
		// EVOH3 earned 10000 and EVOI3 10000; the second buy is not a gain. Base: 100000 + 50000 put in.
		assertThat(e.get("changeCents").asLong()).isEqualTo(20000);
		assertThat(e.get("changeRatio").asDouble()).isCloseTo(20000.0 / 150000, within(1e-12));
		JsonNode ibov = e.get("benchmarks").get("ibovespa");
		assertThat(ibov.get(0).asDouble()).isZero();
		assertThat(ibov.get(4).asDouble()).isCloseTo(0.1, within(1e-12));
	}

	@Test
	void refusesAnUnknownRangeAndDoesNotShowAnotherWorkspace() throws Exception {
		ApiTestSupport owner = user();
		ApiTestSupport stranger = user();
		invest(owner, stock(broker(owner), "EVOJ3", buy("2026-12-01", 100000, 10.0, before())));
		market.history(QuotedClass.STOCK, "EVOJ3", history("2026-12-01", 100));

		owner.call(HttpMethod.GET, "/investments/evolution?range=2y").andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.status").value(400));
		stranger.call(HttpMethod.GET, "/investments/evolution?range=1m").andExpect(status().isNoContent());
	}

}
