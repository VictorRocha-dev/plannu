package com.yelvo.plannu.market.internal.providers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.HistoryRange;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import com.yelvo.plannu.market.RateSeries;
import java.io.IOException;
import java.net.SocketTimeoutException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * The adapter of the public providers, answered by {@link MockRestServiceServer}: nothing here reaches the network. The
 * timeouts themselves belong to the JDK client built by the public constructor; what is tested is what the adapter does with
 * each kind of answer, the retry and the address it builds from text that came from a person.
 */
class HttpMarketDataProviderTests {

	private static final String CHART = "https://query1.finance.yahoo.com/v8/finance/chart/";
	private static final Instant NOW = Instant.parse("2026-12-14T21:00:00Z");

	private MockRestServiceServer fastServer;
	private MockRestServiceServer slowServer;
	private HttpMarketDataProvider provider;

	@BeforeEach
	void arrange() {
		RestClient.Builder fast = RestClient.builder();
		RestClient.Builder slow = RestClient.builder();
		fastServer = MockRestServiceServer.bindTo(fast).build();
		slowServer = MockRestServiceServer.bindTo(slow).build();
		provider = new HttpMarketDataProvider(JsonMapper.builder().build(), Clock.fixed(NOW, ZoneOffset.UTC), fast.build(), slow.build(), Duration.ZERO);
	}

	private static String chart(String meta) {
		return "{\"chart\":{\"result\":[{\"meta\":" + meta + "}],\"error\":null}}";
	}

	private static String quoteBody(double price, double previous) {
		return chart("{\"regularMarketPrice\":" + price + ",\"chartPreviousClose\":" + previous + ",\"regularMarketTime\":" + NOW.getEpochSecond() + "}");
	}

	private static String historyBody(String... pairs) {
		StringBuilder times = new StringBuilder();
		StringBuilder closes = new StringBuilder();
		for (int i = 0; i < pairs.length; i += 2) {
			times.append(i == 0 ? "" : ",").append(Instant.parse(pairs[i] + "T13:00:00Z").getEpochSecond());
			closes.append(i == 0 ? "" : ",").append(pairs[i + 1]);
		}
		return "{\"chart\":{\"result\":[{\"meta\":{},\"timestamp\":[" + times + "],\"indicators\":{\"quote\":[{\"close\":[" + closes + "]}]}}],\"error\":null}}";
	}

	private void answer(MockRestServiceServer server, String url, String body) {
		server.expect(requestTo(url)).andExpect(header(HttpHeaders.USER_AGENT, "Mozilla/5.0")).andExpect(header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE))
			.andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
	}

	// ---- the lists

	@Test
	void readsEveryPageOfTheB3ListAsABrowserWouldAsk() {
		answer(fastServer, "https://brapi.dev/api/quote/list?limit=2000&page=1",
			"{\"stocks\":[{\"stock\":\"PETR4\",\"name\":\"PETROBRAS PN\",\"close\":38.5,\"type\":\"stock\",\"subType\":\"stock\"}],\"totalPages\":2}");
		answer(fastServer, "https://brapi.dev/api/quote/list?limit=2000&page=2",
			"{\"stocks\":[{\"stock\":\"HGLG11\",\"name\":\"PATRIA LOG\",\"close\":160.2,\"type\":\"fund\",\"subType\":\"fii\"}],\"totalPages\":2}");

		List<MarketAsset> all = provider.listB3();

		assertThat(all).extracting(MarketAsset::symbol).containsExactly("PETR4", "HGLG11");
		assertThat(all).extracting(MarketAsset::assetClass).containsExactly(QuotedClass.STOCK, QuotedClass.FII);
		fastServer.verify();
	}

	@Test
	void neverAsksForMoreThanTenPages() {
		for (int page = 1; page <= 10; page++) {
			answer(fastServer, "https://brapi.dev/api/quote/list?limit=2000&page=" + page, "{\"stocks\":[],\"totalPages\":500}");
		}

		assertThat(provider.listB3()).isEmpty();

		fastServer.verify();
	}

	@Test
	void encodesTheTextOfACoinSearchSoItCannotChangeTheHostOrThePath() {
		answer(fastServer, "https://query2.finance.yahoo.com/v1/finance/search?q=..%2Fevil%20coin%26quotesCount%3D99%23x%3Fy&quotesCount=10&newsCount=0",
			"{\"quotes\":[{\"symbol\":\"BTC-USD\",\"shortname\":\"Bitcoin USD\",\"quoteType\":\"CRYPTOCURRENCY\"}]}");

		List<MarketAsset> found = provider.searchCrypto("../evil coin&quotesCount=99#x?y");

		assertThat(found).extracting(MarketAsset::symbol).containsExactly("BTC");
		fastServer.verify();
	}

	// ---- quotes

	@Test
	void readsTheQuoteOfAPaperFromItsB3Symbol() {
		answer(fastServer, CHART + "PETR4.SA?range=1d&interval=1d", quoteBody(38.5, 38));

		Quote quote = provider.quote(QuotedClass.STOCK, "PETR4");

		assertThat(quote).isEqualTo(new Quote(38.5, 38.0, "2026-12-14T21:00:00.000Z"));
		fastServer.verify();
	}

	@Test
	void turnsTheQuoteOfACoinIntoReaisWithTheDollarOfTheMoment() {
		answer(fastServer, CHART + "BTC-USD?range=1d&interval=1d", quoteBody(100000, 98000));
		answer(fastServer, CHART + "USDBRL%3DX?range=1d&interval=1d", quoteBody(5.5, 5.4));

		Quote quote = provider.quote(QuotedClass.CRYPTO, "BTC");

		assertThat(quote.price()).isCloseTo(550000, within(1e-6));
		assertThat(quote.previous()).isCloseTo(539000, within(1e-6));
		fastServer.verify();
	}

	@Test
	void encodesTheSymbolSoItStaysOneSegmentOfTheChartPath() {
		answer(fastServer, CHART + "A%2F..%2F..%2Fv1%3Fx%3D1%23.SA?range=1d&interval=1d", quoteBody(10, 9));

		assertThat(provider.quote(QuotedClass.STOCK, "A/../../v1?x=1#").price()).isEqualTo(10);

		fastServer.verify();
	}

	// ---- histories

	@Test
	void readsTheHistoryOfAPaperWithItsDividendsForTheRange() {
		answer(fastServer, CHART + "PETR4.SA?range=1mo&interval=1d&events=div", historyBody("2026-12-09", "37.5", "2026-12-11", "38.5"));

		History history = provider.history(QuotedClass.STOCK, "PETR4", HistoryRange.M1);

		assertThat(history.points()).extracting(p -> p.date(), p -> p.price()).containsExactly(org.assertj.core.groups.Tuple.tuple("2026-12-09", 37.5),
			org.assertj.core.groups.Tuple.tuple("2026-12-11", 38.5));
		fastServer.verify();
	}

	@Test
	void usesTheIntradayIntervalOfEachShortRange() {
		answer(fastServer, CHART + "PETR4.SA?range=1d&interval=5m&events=div", historyBody("2026-12-14", "38"));
		answer(fastServer, CHART + "PETR4.SA?range=5d&interval=30m&events=div", historyBody("2026-12-14", "38"));
		answer(fastServer, CHART + "PETR4.SA?range=5y&interval=1wk&events=div", historyBody("2026-12-14", "38"));
		answer(fastServer, CHART + "PETR4.SA?range=max&interval=1mo&events=div", historyBody("2026-12-14", "38"));

		assertThat(provider.history(QuotedClass.STOCK, "PETR4", HistoryRange.D1).points().get(0).date()).isEqualTo("2026-12-14T13:00:00.000Z");
		assertThat(provider.history(QuotedClass.STOCK, "PETR4", HistoryRange.W1).points().get(0).date()).isEqualTo("2026-12-14T13:00:00.000Z");
		assertThat(provider.history(QuotedClass.STOCK, "PETR4", HistoryRange.Y5).points().get(0).date()).isEqualTo("2026-12-14");
		assertThat(provider.history(QuotedClass.STOCK, "PETR4", HistoryRange.MAX).points()).hasSize(1);
		fastServer.verify();
	}

	@Test
	void turnsTheHistoryOfACoinIntoReaisPointByPointWithTheDollarOfThatDay() {
		answer(fastServer, CHART + "BTC-USD?range=1mo&interval=1d&events=div", historyBody("2026-12-09", "100", "2026-12-11", "110"));
		answer(fastServer, CHART + "USDBRL%3DX?range=1mo&interval=1d", historyBody("2026-12-10", "5", "2026-12-12", "6"));

		History history = provider.history(QuotedClass.CRYPTO, "BTC", HistoryRange.M1);

		// The 9th has no dollar before it: the first one is used. The 11th takes the dollar of the 10th.
		assertThat(history.points()).extracting(p -> p.date(), p -> p.price()).containsExactly(org.assertj.core.groups.Tuple.tuple("2026-12-09", 500.0),
			org.assertj.core.groups.Tuple.tuple("2026-12-11", 550.0));
		assertThat(history.dividends()).isEmpty();
		fastServer.verify();
	}

	@Test
	void readsTheHistoryOfTheIbovespa() {
		answer(fastServer, CHART + "%5EBVSP?range=1y&interval=1d", historyBody("2026-12-11", "130000"));

		assertThat(provider.ibovespa(HistoryRange.Y1).points()).hasSize(1);

		fastServer.verify();
	}

	// ---- rates

	@Test
	void readsTheRatesOfTheBancoCentralOfThePeriod() {
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withSuccess("[{\"data\":\"11/12/2026\",\"valor\":\"0.055131\"}]", MediaType.APPLICATION_JSON));
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.195/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));
		LocalDate from = LocalDate.parse("2026-12-01");
		LocalDate until = LocalDate.parse("2026-12-14");

		List<Rate> cdi = provider.rates(RateSeries.CDI, from, until);

		assertThat(cdi).hasSize(1);
		assertThat(cdi.get(0).date()).isEqualTo(LocalDate.parse("2026-12-11"));
		assertThat(cdi.get(0).value()).isCloseTo(0.00055131, within(1e-12));
		assertThat(provider.rates(RateSeries.SELIC, from, until)).isEmpty();
		assertThat(provider.rates(RateSeries.IPCA, from, until)).isEmpty();
		assertThat(provider.rates(RateSeries.SAVINGS, from, until)).isEmpty();
		slowServer.verify();
	}

	@Test
	void takesA404OfTheRatesAsNothingPublishedInThePeriod() {
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withStatus(HttpStatus.NOT_FOUND));

		assertThat(provider.rates(RateSeries.CDI, LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-14"))).isEmpty();

		slowServer.verify();
	}

	@Test
	void failsTheRatesOnAnyOtherError() {
		slowServer.expect(requestTo("https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026"))
			.andRespond(withStatus(HttpStatus.FORBIDDEN));

		assertThatThrownBy(() -> provider.rates(RateSeries.CDI, LocalDate.parse("2026-12-01"), LocalDate.parse("2026-12-14")))
			.isInstanceOf(MarketUnavailableException.class).hasMessage("api.bcb.gov.br answered 403");
	}

	// ---- failures and retry

	private static final String PETR_QUOTE = CHART + "PETR4.SA?range=1d&interval=1d";

	@Test
	void triesAgainOnA5xxAndGivesTheSecondAnswer() {
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withStatus(HttpStatus.BAD_GATEWAY));
		answer(fastServer, PETR_QUOTE, quoteBody(38.5, 38));

		assertThat(provider.quote(QuotedClass.STOCK, "PETR4").price()).isEqualTo(38.5);

		fastServer.verify();
	}

	@Test
	void givesUpAfterTheSecondA5xx() {
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withStatus(HttpStatus.INTERNAL_SERVER_ERROR));

		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class)
			.hasMessage("query1.finance.yahoo.com answered 500");

		fastServer.verify();
	}

	@Test
	void doesNotTryAgainOnA4xxNotEvenA429() {
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class).hasMessage("query1.finance.yahoo.com answered 429");

		// One request only: a second one would have found no expectation left.
		fastServer.verify();
	}

	@Test
	void triesAgainAfterATimeoutAndFailsWhenItHappensTwice() {
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withException(new SocketTimeoutException("Read timed out")));
		answer(fastServer, PETR_QUOTE, quoteBody(38.5, 38));
		assertThat(provider.quote(QuotedClass.STOCK, "PETR4").price()).isEqualTo(38.5);
		fastServer.verify();

		fastServer.reset();
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withException(new SocketTimeoutException("Read timed out")));
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withException(new IOException("Connection reset")));
		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class)
			.hasMessage("query1.finance.yahoo.com did not answer").hasCauseInstanceOf(RuntimeException.class);
		fastServer.verify();
	}

	@Test
	void failsOnAMalformedAnswerAfterTryingAgainAndOnOneThatIsNotWhatWasAsked() {
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withSuccess("not json {", MediaType.APPLICATION_JSON));
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withSuccess("<html>Too Many Requests</html>", MediaType.APPLICATION_JSON));
		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class);
		fastServer.verify();

		fastServer.reset();
		answer(fastServer, PETR_QUOTE, "{\"chart\":{\"result\":null,\"error\":{\"code\":\"Not Found\"}}}");
		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class).hasMessageContaining("Yahoo");
		fastServer.verify();

		fastServer.reset();
		answer(fastServer, "https://brapi.dev/api/quote/list?limit=2000&page=1", "{\"error\":true,\"message\":\"Too many requests\"}");
		assertThatThrownBy(() -> provider.listB3()).isInstanceOf(MarketUnavailableException.class);
		fastServer.verify();

		fastServer.reset();
		fastServer.expect(requestTo(PETR_QUOTE)).andRespond(withSuccess("", MediaType.APPLICATION_JSON));
		assertThatThrownBy(() -> provider.quote(QuotedClass.STOCK, "PETR4")).isInstanceOf(MarketUnavailableException.class);
	}

	@Test
	void callsTheConfiguredBaseAddressesInPlaceOfThePublicHostsAndKeepsThePaths() {
		RestClient.Builder fast = RestClient.builder();
		RestClient.Builder slow = RestClient.builder();
		MockRestServiceServer fastLocal = MockRestServiceServer.bindTo(fast).build();
		MockRestServiceServer slowLocal = MockRestServiceServer.bindTo(slow).build();
		MarketHosts hosts = new MarketHosts("http://localhost:9/brapi/", "http://localhost:9", "http://localhost:9/search", "http://localhost:9/bcb");
		HttpMarketDataProvider local = new HttpMarketDataProvider(JsonMapper.builder().build(), Clock.fixed(NOW, ZoneOffset.UTC), fast.build(),
			slow.build(), Duration.ZERO, hosts);

		answer(fastLocal, "http://localhost:9/brapi/api/quote/list?limit=2000&page=1", "{\"stocks\":[],\"totalPages\":1}");
		answer(fastLocal, "http://localhost:9/v8/finance/chart/PETR4.SA?range=1d&interval=1d", quoteBody(40, 39));
		answer(fastLocal, "http://localhost:9/search/v1/finance/search?q=btc&quotesCount=10&newsCount=0", "{\"quotes\":[]}");
		answer(slowLocal, "http://localhost:9/bcb/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=01/12/2026&dataFinal=14/12/2026", "[]");

		assertThat(local.listB3()).isEmpty();
		assertThat(local.quote(QuotedClass.STOCK, "PETR4").price()).isEqualTo(40);
		assertThat(local.searchCrypto("btc")).isEmpty();
		assertThat(local.rates(RateSeries.CDI, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 14))).isEmpty();
		fastLocal.verify();
		slowLocal.verify();
	}

}
