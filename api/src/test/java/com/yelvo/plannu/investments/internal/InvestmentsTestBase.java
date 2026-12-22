package com.yelvo.plannu.investments.internal;

import com.yelvo.plannu.ApiTestSupport;
import com.yelvo.plannu.market.internal.FakeMarketConfig;
import com.yelvo.plannu.market.internal.FakeMarketProvider;
import com.yelvo.plannu.planning.internal.PlanningTestBase;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import tools.jackson.databind.JsonNode;

/**
 * Arrangement of the investments tests: a clock the test sets (the day of the old tests is {@link #TODAY}) and a fake market.
 */
@Import(FakeMarketConfig.class)
public abstract class InvestmentsTestBase extends PlanningTestBase {

	@Autowired
	protected FakeMarketProvider market;

	@Autowired
	private com.yelvo.plannu.market.internal.services.MarketService marketService;

	@Autowired
	private org.springframework.jdbc.core.JdbcOperations jdbc;

	/**
	 * The stored prices, the rates and the memory of failures are global to the run and the clock is fixed: every test starts
	 * from an empty market, so what one stored or failed never leaks into the next.
	 */
	@BeforeEach
	@SuppressWarnings("unchecked")
	void emptyMarket() {
		jdbc.update("DELETE FROM market_cache");
		jdbc.update("DELETE FROM market_rates");
		((Map<String, Long>) org.springframework.test.util.ReflectionTestUtils.getField(marketService, "failures")).clear();
		((Map<String, Object>) org.springframework.test.util.ReflectionTestUtils.getField(marketService, "searches")).clear();
		market.reset();
		today(TODAY);
	}

	protected static Map<String, Object> side(String type, String accountId) {
		Map<String, Object> side = new HashMap<>();
		side.put("type", type);
		side.put("accountId", accountId);
		return side;
	}

	protected static Map<String, Object> here() {
		return side("HERE", null);
	}

	protected static Map<String, Object> before() {
		return side("BEFORE", null);
	}

	protected static Map<String, Object> from(String accountId) {
		return side("ACCOUNT", accountId);
	}

	protected static Map<String, Object> move(String kind, String date, long cents, Double quantity, Map<String, Object> side) {
		Map<String, Object> move = new HashMap<>();
		move.put("kind", kind);
		move.put("date", date);
		move.put("amountCents", cents);
		move.put("quantity", quantity);
		move.put("side", side);
		return move;
	}

	protected static Map<String, Object> buy(String date, long cents, Double quantity, Map<String, Object> side) {
		return move("BUY", date, cents, quantity, side);
	}

	protected static Map<String, Object> sell(String date, long cents, Double quantity, Map<String, Object> side) {
		return move("SELL", date, cents, quantity, side);
	}

	protected static Map<String, Object> dividend(String date, long cents, Map<String, Object> side) {
		return move("DIVIDEND", date, cents, null, side);
	}

	protected static Map<String, Object> stock(String accountId, String symbol, Map<String, Object> first) {
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", accountId);
		body.put("assetClass", "STOCK");
		body.put("name", symbol + " name");
		body.put("symbol", symbol);
		body.put("first", first);
		return body;
	}

	protected static Map<String, Object> cdb(String accountId, Map<String, Object> first) {
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", accountId);
		body.put("assetClass", "FIXED");
		body.put("name", "CDB Banco X");
		body.put("product", "CDB");
		Map<String, Object> terms = new HashMap<>();
		terms.put("index", "CDI");
		terms.put("rate", 1);
		terms.put("maturity", null);
		body.put("terms", terms);
		body.put("first", first);
		return body;
	}

	protected static Map<String, Object> fund(String accountId, Map<String, Object> first) {
		Map<String, Object> body = new HashMap<>();
		body.put("accountId", accountId);
		body.put("assetClass", "FUND");
		body.put("name", "Fundo Y");
		body.put("first", first);
		return body;
	}

	/** A new account for investments. */
	protected static String broker(ApiTestSupport api) throws Exception {
		return api.read(api.call(HttpMethod.POST, "/investments/accounts", Map.of("name", "Corretora")), "/id");
	}

	protected static String invest(ApiTestSupport api, Map<String, Object> body) throws Exception {
		return api.read(api.call(HttpMethod.POST, "/investments", body), "/id");
	}

	protected static String addMove(ApiTestSupport api, String investmentId, Map<String, Object> move) throws Exception {
		return api.read(api.call(HttpMethod.POST, "/investments/" + investmentId + "/moves", move), "/id");
	}

	protected JsonNode portfolio(ApiTestSupport api) throws Exception {
		return json.readTree(api.call(HttpMethod.GET, "/investments").andReturn().getResponse().getContentAsString());
	}

	protected JsonNode holding(ApiTestSupport api, String id) throws Exception {
		for (JsonNode h : portfolio(api).get("holdings")) {
			if (h.get("id").asText().equals(id)) {
				return h;
			}
		}
		throw new AssertionError("No holding " + id);
	}

	protected static List<String> ids(JsonNode array, String field) {
		List<String> out = new java.util.ArrayList<>();
		array.forEach(n -> out.add(n.get(field).asText()));
		return out;
	}

}
