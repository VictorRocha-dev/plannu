package com.yelvo.plannu.market.internal.providers;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.yelvo.plannu.market.Dividend;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.PricePoint;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Port of the parse describes of web/test/market.test.ts: what each provider answers, read into the shapes of the app. */
class MarketParsersParityTests {

	private static final JsonMapper JSON = JsonMapper.builder().build();

	private static JsonNode j(String text) {
		return JSON.readTree(text);
	}

	private static long seconds(String iso) {
		return Instant.parse(iso).getEpochSecond();
	}

	private static String row(String stock, String name, String close, String type, String subType) {
		return "{\"stock\":\"" + stock + "\",\"name\":\"" + name + "\",\"close\":" + close + ",\"change\":0.5,\"volume\":1000,\"type\":\""
			+ type + "\",\"subType\":" + (subType == null ? "null" : "\"" + subType + "\"") + "}";
	}

	private static List<MarketAsset> only(String stock) {
		return MarketParsers.parseB3Page(j("{\"stocks\":[" + stock + "]}")).assets();
	}

	private static MarketAsset asset(String symbol, String name, QuotedClass assetClass, Double price, Double change, String sector) {
		return new MarketAsset(symbol, name, assetClass, price, change, sector);
	}

	// ---- B3 list

	@Test
	void readsEachKindOfPaperWithItsClassAndPrice() {
		String page = "{\"indexes\":[{\"stock\":\"^BVSP\"}],\"stocks\":[" + row("PETR4", "PETROBRAS PN", "38.5", "stock", "stock") + ","
			+ row("TAEE11", "TAESA UNT", "35.1", "stock", "unit") + ","
			+ row("HGLG11", "PATRIA LOG - FUNDO DE INVESTIMENTO IMOBILIARIO - RESPONSABILIDADE LIMITADA", "160.2", "fund", "fii") + ","
			+ row("KNCA11", "KINEA AGRO", "90", "fund", "fi-agro") + "," + row("BOVA11", "ISHARES IBOVESPA", "130", "fund", "etf") + ","
			+ row("AAPL34", "APPLE DRN", "60.4", "bdr", "bdr") + "," + row("petr3", "PETROBRAS ON", "41", "stock", "stock")
			+ "],\"currentPage\":1,\"totalPages\":3,\"itemsPerPage\":2000,\"totalCount\":5200,\"hasNextPage\":true}";

		MarketParsers.B3Page parsed = MarketParsers.parseB3Page(j(page));

		assertThat(parsed.pages()).isEqualTo(3);
		assertThat(parsed.assets()).containsExactly(asset("PETR4", "PETROBRAS PN", QuotedClass.STOCK, 38.5, 0.005, null),
			asset("TAEE11", "TAESA UNT", QuotedClass.STOCK, 35.1, 0.005, null),
			asset("HGLG11", "PATRIA LOG", QuotedClass.FII, 160.2, 0.005, null), asset("KNCA11", "KINEA AGRO", QuotedClass.FII, 90.0, 0.005, null),
			asset("BOVA11", "ISHARES IBOVESPA", QuotedClass.ETF, 130.0, 0.005, null),
			asset("AAPL34", "APPLE DRN", QuotedClass.BDR, 60.4, 0.005, null), asset("PETR3", "PETROBRAS ON", QuotedClass.STOCK, 41.0, 0.005, null));
	}

	@Test
	void leavesOutTheFractionalMarketAndWhatIsNotAPaper() {
		assertThat(only(row("PETR4F", "PETROBRAS PN", "38.4", "stock", "stock"))).isEmpty();
		assertThat(only(row("^BVSP", "IBOVESPA", "130000", "index", "index"))).isEmpty();
		assertThat(only(row("PETRA123", "OPTION", "1", "stock", "stock"))).isEmpty();
		assertThat(only(row("ABCD11", "UNKNOWN KIND", "1", "stock", "warrant"))).isEmpty();
		for (String odd : List.of("null", "\"PETR4\"", "4", "{}", "{\"stock\":12,\"subType\":\"stock\"}", "{\"stock\":null}",
			"{\"stock\":\"VALE3\",\"subType\":4}")) {
			assertThat(only(odd)).isEmpty();
		}
	}

	@Test
	void takesAFundWithNoSubtypeAsAnFii() {
		assertThat(only(row("MXRF11", "MAXI RENDA", "10", "fund", null))).containsExactly(asset("MXRF11", "MAXI RENDA", QuotedClass.FII, 10.0, 0.005, null));
	}

	@Test
	void usesTheCodeWhenTheNameIsMissingOrSaysNothing() {
		assertThat(only("{\"stock\":\"VALE3\",\"subType\":\"stock\",\"close\":60}"))
			.containsExactly(asset("VALE3", "VALE3", QuotedClass.STOCK, 60.0, null, null));
		assertThat(only(row("XPTO11", "FUNDO DE INVESTIMENTO IMOBILIÁRIO", "10", "fund", "fii")).get(0).name()).isEqualTo("XPTO11");
	}

	@Test
	void hasNoPriceWhenTheCloseIsNotAPositiveNumber() {
		for (String close : List.of("null", "0", "-1", "\"38.5\"")) {
			assertThat(only("{\"stock\":\"VALE3\",\"name\":\"VALE ON\",\"subType\":\"stock\",\"close\":" + close + "}"))
				.containsExactly(asset("VALE3", "VALE ON", QuotedClass.STOCK, null, null, null));
		}
		assertThat(only("{\"stock\":\"VALE3\",\"name\":\"VALE ON\",\"subType\":\"stock\"}").get(0).price()).isNull();
	}

	@Test
	void readsTheChangeOfTheDayAsAFractionAndNothingWhenItIsNotANumber() {
		java.util.function.Function<String, Double> change = value -> only(
			"{\"stock\":\"VALE3\",\"name\":\"VALE ON\",\"subType\":\"stock\",\"close\":60,\"change\":" + value + "}").get(0).change();
		assertThat(change.apply("-1.25")).isCloseTo(-0.0125, within(1e-12));
		assertThat(change.apply("2")).isCloseTo(0.02, within(1e-12));
		assertThat(change.apply("0")).isEqualTo(0.0);
		for (String odd : List.of("null", "\"1.5\"")) {
			assertThat(change.apply(odd)).isNull();
		}
	}

	@Test
	void takesTheSectorFromTheSubsectorTrimmedAndNothingWhenEmpty() {
		java.util.function.Function<String, String> sector = value -> only(
			"{\"stock\":\"VALE3\",\"name\":\"VALE ON\",\"subType\":\"stock\",\"close\":60,\"sector\":\"Non-Energy Minerals\",\"subsector\":" + value + "}")
			.get(0).sector();
		assertThat(sector.apply("\"  Mineração  \"")).isEqualTo("Mineração");
		assertThat(sector.apply("\" Transporte Ferroviário\\t\"")).isEqualTo("Transporte Ferroviário");
		assertThat(sector.apply("\"Energia Elétrica\"")).isEqualTo("Energia Elétrica");
		for (String odd : List.of("null", "\"\"", "\"   \"", "12")) {
			assertThat(sector.apply(odd)).isNull();
		}
	}

	@Test
	void countsOnePageWhenTheAnswerDoesNotSayAndThrowsOnWhatIsNotAnAnswer() {
		MarketParsers.B3Page empty = MarketParsers.parseB3Page(j("{\"stocks\":[]}"));
		assertThat(empty.assets()).isEmpty();
		assertThat(empty.pages()).isEqualTo(1);
		for (String bad : List.of("null", "\"error\"", "[]", "{}", "{\"stocks\":\"none\"}", "{\"error\":true,\"message\":\"Too many requests\"}")) {
			assertThatThrownBy(() -> MarketParsers.parseB3Page(j(bad))).isInstanceOf(MarketUnavailableException.class);
		}
		assertThatThrownBy(() -> MarketParsers.parseB3Page(null)).isInstanceOf(MarketUnavailableException.class);
	}

	// ---- crypto search

	@Test
	void keepsOnlyTheCoinsPricedInDollars() {
		String body = "{\"count\":6,\"quotes\":[{\"symbol\":\"BTC-USD\",\"shortname\":\"Bitcoin USD\",\"longname\":\"Bitcoin USD\",\"quoteType\":\"CRYPTOCURRENCY\"},"
			+ "{\"symbol\":\"BTC-EUR\",\"shortname\":\"Bitcoin EUR\",\"quoteType\":\"CRYPTOCURRENCY\"},"
			+ "{\"symbol\":\"BTC-USD\",\"shortname\":\"A fund\",\"quoteType\":\"ETF\"},{\"symbol\":\"BTC=F\",\"quoteType\":\"FUTURE\"},"
			+ "{\"symbol\":\"1INCH-USD\",\"shortname\":\"1inch USD\",\"quoteType\":\"CRYPTOCURRENCY\"},"
			+ "{\"symbol\":\"NAMELESS-USD\",\"quoteType\":\"CRYPTOCURRENCY\"},{\"isYahooFinance\":false,\"name\":\"A company\"},null],\"news\":[]}";

		assertThat(MarketParsers.parseCryptoSearch(j(body))).containsExactly(asset("BTC", "Bitcoin", QuotedClass.CRYPTO, null, null, null),
			asset("1INCH", "1inch", QuotedClass.CRYPTO, null, null, null), asset("NAMELESS", "NAMELESS", QuotedClass.CRYPTO, null, null, null));
	}

	@Test
	void isEmptyWhenNothingWasFoundAndThrowsWhenItIsNotAnAnswer() {
		assertThat(MarketParsers.parseCryptoSearch(j("{\"quotes\":[]}"))).isEmpty();
		assertThat(MarketParsers.parseCryptoSearch(j("{}"))).isEmpty();
		assertThatThrownBy(() -> MarketParsers.parseCryptoSearch(j("null"))).isInstanceOf(MarketUnavailableException.class);
		assertThatThrownBy(() -> MarketParsers.parseCryptoSearch(j("\"<html>\""))).isInstanceOf(MarketUnavailableException.class);
	}

	// ---- quote

	private static JsonNode chart(String result) {
		return j("{\"chart\":{\"result\":" + (result == null ? "null" : "[" + result + "]") + ",\"error\":null}}");
	}

	private static final Instant NOW = Instant.parse("2026-12-14T21:00:00Z");

	private static String meta(String price, String chartPrevious, String previous) {
		return "{\"meta\":{\"currency\":\"BRL\",\"symbol\":\"PETR4.SA\",\"regularMarketTime\":" + seconds("2026-12-14T20:07:00Z")
			+ ",\"regularMarketPrice\":" + price + ",\"chartPreviousClose\":" + chartPrevious + ",\"previousClose\":" + previous + "}}";
	}

	@Test
	void readsThePriceTheDayBeforeAndTheTime() {
		assertThat(MarketParsers.parseQuote(chart(meta("38.5", "38", "37")), 1, NOW)).isEqualTo(new Quote(38.5, 38.0, "2026-12-14T20:07:00.000Z"));
	}

	@Test
	void turnsAnotherCurrencyIntoReais() {
		Quote quote = MarketParsers.parseQuote(chart(meta("100000", "98000", "37")), 5.5, NOW);

		assertThat(quote.price()).isCloseTo(550000, within(1e-6));
		assertThat(quote.previous()).isCloseTo(539000, within(1e-6));
	}

	@Test
	void goesWithoutTheDayBeforeWhenThereIsNone() {
		assertThat(MarketParsers.parseQuote(chart(meta("38.5", "null", "37")), 1, NOW).previous()).isEqualTo(37.0);
		assertThat(MarketParsers.parseQuote(chart(meta("38.5", "null", "0")), 1, NOW).previous()).isNull();
		// No market time: the moment it was asked.
		assertThat(MarketParsers.parseQuote(chart("{\"meta\":{\"regularMarketPrice\":10}}"), 1, NOW).at()).isEqualTo("2026-12-14T21:00:00.000Z");
	}

	@Test
	void throwsOnAnErrorNoResultNoMetaNoPriceOrNoAnswer() {
		List<JsonNode> bad = List.of(j("{\"chart\":{\"result\":null,\"error\":{\"code\":\"Not Found\"}}}"), j("{\"chart\":{\"result\":[],\"error\":null}}"),
			chart("{}"), chart(meta("null", "1", "1")), chart(meta("0", "1", "1")), chart(meta("\"38.5\"", "1", "1")), j("null"),
			j("\"Too Many Requests\""), j("[]"));
		for (JsonNode body : bad) {
			assertThatThrownBy(() -> MarketParsers.parseQuote(body, 1, NOW)).isInstanceOf(MarketUnavailableException.class);
		}
	}

	// ---- history

	private static JsonNode history() {
		return chart("{\"meta\":{\"currency\":\"BRL\"},\"timestamp\":[" + seconds("2026-12-09T13:00:00Z") + "," + seconds("2026-12-10T13:00:00Z") + ","
			+ seconds("2026-12-11T13:00:00Z") + "],\"events\":{\"dividends\":{\"1\":{\"amount\":0.35,\"date\":" + seconds("2026-06-01T13:00:00Z")
			+ "},\"2\":{\"amount\":0.4,\"date\":" + seconds("2026-12-10T13:00:00Z") + "},\"3\":{\"amount\":null,\"date\":1},\"4\":{\"amount\":1}}},"
			+ "\"indicators\":{\"quote\":[{\"close\":[37.5,null,38.5],\"open\":[1,2,3]}]}}");
	}

	@Test
	void skipsTheDaysWithNoCloseAndListsTheDividendsNewestFirst() {
		History parsed = MarketParsers.parseHistory(history(), false, false);

		assertThat(parsed.points()).containsExactly(new PricePoint("2026-12-09", 37.5), new PricePoint("2026-12-11", 38.5));
		assertThat(parsed.dividends()).containsExactly(new Dividend(LocalDate.parse("2026-12-10"), 0.4), new Dividend(LocalDate.parse("2026-06-01"), 0.35));
	}

	@Test
	void keepsOnePointADayTheLastOne() {
		JsonNode twice = chart("{\"timestamp\":[" + seconds("2026-12-11T13:00:00Z") + "," + seconds("2026-12-11T20:00:00Z")
			+ "],\"indicators\":{\"quote\":[{\"close\":[38,39]}]}}");

		assertThat(MarketParsers.parseHistory(twice, false, false).points()).containsExactly(new PricePoint("2026-12-11", 39.0));
	}

	@Test
	void turnsTheDayInBrasiliaOrInUtcForTheMarketsThatNeverClose() {
		JsonNode midnight = chart("{\"timestamp\":[" + seconds("2026-12-11T00:00:00Z") + "],\"indicators\":{\"quote\":[{\"close\":[500000]}]}}");

		assertThat(MarketParsers.parseHistory(midnight, false, false).points().get(0).date()).isEqualTo("2026-12-10");
		assertThat(MarketParsers.parseHistory(midnight, true, false).points().get(0).date()).isEqualTo("2026-12-11");
	}

	@Test
	void keepsEveryMomentOfTheDayOnTheIntradayRanges() {
		JsonNode day = chart("{\"timestamp\":[" + seconds("2026-12-14T13:00:00Z") + "," + seconds("2026-12-14T13:05:00Z") + ","
			+ seconds("2026-12-14T13:10:00Z") + "," + seconds("2026-12-14T13:15:00Z") + "],\"events\":{\"dividends\":{\"1\":{\"amount\":0.4,\"date\":"
			+ seconds("2026-12-14T13:00:00Z") + "}}},\"indicators\":{\"quote\":[{\"close\":[38,38.2,null,38.1]}]}}");
		List<PricePoint> moments = List.of(new PricePoint("2026-12-14T13:00:00.000Z", 38), new PricePoint("2026-12-14T13:05:00.000Z", 38.2),
			new PricePoint("2026-12-14T13:15:00.000Z", 38.1));

		History intraday = MarketParsers.parseHistory(day, false, true);

		assertThat(intraday.points()).isEqualTo(moments);
		assertThat(intraday.dividends()).containsExactly(new Dividend(LocalDate.parse("2026-12-14"), 0.4));
		assertThat(MarketParsers.parseHistory(day, true, true).points()).isEqualTo(moments);
		assertThat(MarketParsers.parseHistory(day, false, false).points()).containsExactly(new PricePoint("2026-12-14", 38.1));
	}

	@Test
	void isEmptyWhenThePeriodHasNothingAndThrowsOnWhatIsNotAnAnswer() {
		for (String result : List.of("{\"meta\":{}}", "{\"timestamp\":[1],\"indicators\":{}}", "{\"timestamp\":[1],\"indicators\":{\"quote\":[{}]}}",
			"{\"timestamp\":\"x\",\"events\":{\"dividends\":null}}")) {
			History empty = MarketParsers.parseHistory(chart(result), false, false);
			assertThat(empty.points()).isEmpty();
			assertThat(empty.dividends()).isEmpty();
		}
		for (String bad : List.of("null", "{}", "{\"chart\":null}", "{\"chart\":{\"result\":null}}", "\"Too Many Requests\"")) {
			assertThatThrownBy(() -> MarketParsers.parseHistory(j(bad), false, false)).isInstanceOf(MarketUnavailableException.class);
		}
	}

	// ---- rates

	@Test
	void readsTheDayAndThePercentage() {
		List<Rate> rates = MarketParsers.parseRates(j("[{\"data\":\"11/12/2026\",\"valor\":\"0.055131\"},{\"data\":\"14/12/2026\",\"valor\":\"-0.11\"},"
			+ "{\"data\":\"15/12/2026\",\"valor\":\"0.00\"}]"));

		assertThat(rates).extracting(Rate::date).containsExactly(LocalDate.parse("2026-12-11"), LocalDate.parse("2026-12-14"), LocalDate.parse("2026-12-15"));
		assertThat(rates.get(0).value()).isCloseTo(0.00055131, within(1e-12));
		assertThat(rates.get(1).value()).isCloseTo(-0.0011, within(1e-12));
		assertThat(rates.get(2).value()).isEqualTo(0);
	}

	@Test
	void dropsTheRowsItDoesNotUnderstandAndThrowsOnWhatIsNotAnAnswer() {
		assertThat(MarketParsers.parseRates(j("[{\"data\":\"2026-12-11\",\"valor\":\"0.05\"},{\"data\":\"11/12/2026\",\"valor\":\"\"},"
			+ "{\"data\":\"11/12/2026\",\"valor\":\"0,05\"},{\"data\":\"11/12/2026\"},{\"valor\":\"1\"},null,\"x\",{\"data\":\"31/02/2026\",\"valor\":\"1\"}]")))
			.isEmpty();
		assertThat(MarketParsers.parseRates(j("[]"))).isEmpty();
		for (String bad : List.of("null", "{}", "\"<html>\"", "{\"error\":\"Value(s) not found\"}")) {
			assertThatThrownBy(() -> MarketParsers.parseRates(j(bad))).isInstanceOf(MarketUnavailableException.class);
		}
		assertThatThrownBy(() -> MarketParsers.parseRates(null)).isInstanceOf(MarketUnavailableException.class);
	}

}
