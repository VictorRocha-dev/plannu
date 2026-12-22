package com.yelvo.plannu.market.internal.providers;

import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The public addresses the web app used, with no key: brapi (the list of B3), Yahoo (prices, histories, coins) and the
 * Banco Central (rates). Yahoo's are not an official product: see docs/ROADMAP.md before a public launch.
 * Every call has a timeout and one retry with a short backoff on a network failure or a 5xx; a 429 or a 4xx is not retried.
 * This is the only class that reaches the network; the tests replace it.
 */
public class HttpMarketDataProvider implements MarketDataProvider {

	private static final Logger log = LoggerFactory.getLogger(HttpMarketDataProvider.class);

	private static final Duration TIMEOUT = Duration.ofSeconds(6);
	private static final Duration RATES_TIMEOUT = Duration.ofSeconds(12);
	private static final Duration BACKOFF = Duration.ofMillis(300);
	private static final int MAX_PAGES = 10;
	private static final String DOLLAR = "USDBRL=X";
	private static final String TODAY = "range=1d&interval=1d";
	private static final DateTimeFormatter BR_DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

	private static final Map<RateSeries, Integer> SERIES = new EnumMap<>(Map.of(RateSeries.CDI, 12, RateSeries.SELIC, 11,
		RateSeries.IPCA, 433, RateSeries.SAVINGS, 195));

	private static final Map<HistoryRange, String> RANGE = new EnumMap<>(Map.of(
		HistoryRange.D1, "range=1d&interval=5m",
		HistoryRange.W1, "range=5d&interval=30m",
		HistoryRange.M1, "range=1mo&interval=1d",
		HistoryRange.M3, "range=3mo&interval=1d",
		HistoryRange.M6, "range=6mo&interval=1d",
		HistoryRange.Y1, "range=1y&interval=1d",
		HistoryRange.Y5, "range=5y&interval=1wk",
		HistoryRange.MAX, "range=max&interval=1mo"));

	private final RestClient fast;
	private final RestClient slow;
	private final ObjectMapper json;
	private final Clock clock;
	private final Duration backoff;
	private final MarketHosts hosts;

	public HttpMarketDataProvider(ObjectMapper json, Clock clock, MarketHosts hosts) {
		this(json, clock, client(TIMEOUT), client(RATES_TIMEOUT), BACKOFF, hosts);
	}

	/** The clients and the wait between attempts are given so a test can answer in place of the providers. */
	HttpMarketDataProvider(ObjectMapper json, Clock clock, RestClient fast, RestClient slow, Duration backoff) {
		this(json, clock, fast, slow, backoff, MarketHosts.publicHosts());
	}

	HttpMarketDataProvider(ObjectMapper json, Clock clock, RestClient fast, RestClient slow, Duration backoff, MarketHosts hosts) {
		this.hosts = hosts;
		this.json = json;
		this.clock = clock;
		this.fast = fast;
		this.slow = slow;
		this.backoff = backoff;
	}

	private static RestClient client(Duration timeout) {
		HttpClient http = HttpClient.newBuilder().connectTimeout(timeout).followRedirects(HttpClient.Redirect.NORMAL).build();
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
		factory.setReadTimeout(timeout);
		return RestClient.builder().requestFactory(factory).build();
	}

	/** Yahoo refuses requests with no browser name. */
	private JsonNode getJson(RestClient client, String url) {
		RuntimeException last = null;
		for (int attempt = 0; attempt < 2; attempt++) {
			try {
				byte[] body = client.get().uri(URI.create(url)).header(HttpHeaders.USER_AGENT, "Mozilla/5.0")
					.accept(MediaType.APPLICATION_JSON).retrieve()
					.onStatus(HttpStatusCode::isError, (request, response) -> {
						throw new MarketUnavailableException(URI.create(url).getHost() + " answered " + response.getStatusCode().value());
					})
					.body(byte[].class);
				return json.readTree(body == null ? new byte[0] : body);
			}
			catch (MarketUnavailableException e) {
				last = e;
				// A client error (429 included) will not change in 300 ms.
				if (e.getMessage().matches(".* answered 4\\d\\d")) {
					break;
				}
			}
			catch (RuntimeException e) {
				last = new MarketUnavailableException(URI.create(url).getHost() + " did not answer", e);
			}
			sleep();
		}
		throw last;
	}

	private void sleep() {
		try {
			Thread.sleep(backoff);
		}
		catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	private static String yahooSymbol(QuotedClass assetClass, String symbol) {
		return assetClass == QuotedClass.CRYPTO ? symbol + "-USD" : symbol + ".SA";
	}

	private static String encode(String value) {
		return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
	}

	private JsonNode chart(String symbol, String query) {
		return getJson(fast, hosts.yahooChart() + "/v8/finance/chart/" + encode(symbol) + "?" + query);
	}

	@Override
	public List<MarketAsset> listB3() {
		MarketParsers.B3Page first = page(1);
		List<MarketAsset> all = new ArrayList<>(first.assets());
		for (int n = 2; n <= Math.min(first.pages(), MAX_PAGES); n++) {
			all.addAll(page(n).assets());
		}
		return all;
	}

	private MarketParsers.B3Page page(int n) {
		return MarketParsers.parseB3Page(getJson(fast, hosts.brapi() + "/api/quote/list?limit=2000&page=" + n));
	}

	@Override
	public List<MarketAsset> searchCrypto(String text) {
		return MarketParsers.parseCryptoSearch(getJson(fast,
			hosts.yahooSearch() + "/v1/finance/search?q=" + encode(text) + "&quotesCount=10&newsCount=0"));
	}

	@Override
	public Quote quote(QuotedClass assetClass, String symbol) {
		JsonNode body = chart(yahooSymbol(assetClass, symbol), TODAY);
		double fx = assetClass == QuotedClass.CRYPTO ? MarketParsers.parseQuote(chart(DOLLAR, TODAY), 1, clock.instant()).price() : 1;
		return MarketParsers.parseQuote(body, fx, clock.instant());
	}

	@Override
	public History ibovespa(HistoryRange range) {
		return MarketParsers.parseHistory(chart("^BVSP", RANGE.get(range)), false, range.intraday());
	}

	@Override
	public History history(QuotedClass assetClass, String symbol, HistoryRange range) {
		boolean crypto = assetClass == QuotedClass.CRYPTO;
		JsonNode body = chart(yahooSymbol(assetClass, symbol), RANGE.get(range) + "&events=div");
		History history = MarketParsers.parseHistory(body, crypto, range.intraday());
		if (!crypto) {
			return history;
		}
		// Each point takes the dollar of that moment, or of the last one before it.
		List<com.yelvo.plannu.market.PricePoint> rates = MarketParsers.parseHistory(chart(DOLLAR, RANGE.get(range)), false, range.intraday()).points();
		List<com.yelvo.plannu.market.PricePoint> points = new ArrayList<>();
		for (com.yelvo.plannu.market.PricePoint p : history.points()) {
			com.yelvo.plannu.market.PricePoint fx = null;
			for (com.yelvo.plannu.market.PricePoint r : rates) {
				if (r.date().compareTo(p.date()) <= 0) {
					fx = r;
				}
			}
			if (fx == null && !rates.isEmpty()) {
				fx = rates.get(0);
			}
			if (fx != null) {
				points.add(new com.yelvo.plannu.market.PricePoint(p.date(), p.price() * fx.price()));
			}
		}
		return new History(points, List.of());
	}

	@Override
	public List<Rate> rates(RateSeries series, LocalDate from, LocalDate until) {
		String url = hosts.bcb() + "/dados/serie/bcdata.sgs." + SERIES.get(series)
			+ "/dados?formato=json&dataInicial=" + BR_DATE.format(from) + "&dataFinal=" + BR_DATE.format(until);
		try {
			return MarketParsers.parseRates(getJson(slow, url));
		}
		catch (MarketUnavailableException e) {
			// Nothing published in the period.
			if (e.getMessage().endsWith("answered 404")) {
				log.debug("No rates of {} from {} to {}", series, from, until);
				return List.of();
			}
			throw e;
		}
	}

}
