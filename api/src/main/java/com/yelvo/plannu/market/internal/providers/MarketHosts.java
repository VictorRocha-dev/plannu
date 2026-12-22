package com.yelvo.plannu.market.internal.providers;

/**
 * The base addresses of the public providers (scheme and host, and a path prefix if the host has one). The defaults are the
 * real hosts; a test harness can point them at a local server with fixed data through configuration, so no fake provider
 * has to live in the production code. A trailing slash is ignored.
 */
public record MarketHosts(String brapi, String yahooChart, String yahooSearch, String bcb) {

	public static final String BRAPI = "https://brapi.dev";
	public static final String YAHOO_CHART = "https://query1.finance.yahoo.com";
	public static final String YAHOO_SEARCH = "https://query2.finance.yahoo.com";
	public static final String BCB = "https://api.bcb.gov.br";

	public MarketHosts {
		brapi = trim(brapi);
		yahooChart = trim(yahooChart);
		yahooSearch = trim(yahooSearch);
		bcb = trim(bcb);
	}

	public static MarketHosts publicHosts() {
		return new MarketHosts(BRAPI, YAHOO_CHART, YAHOO_SEARCH, BCB);
	}

	private static String trim(String base) {
		return base.endsWith("/") ? base.substring(0, base.length() - 1) : base;
	}

}
