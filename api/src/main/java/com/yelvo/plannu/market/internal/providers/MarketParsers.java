package com.yelvo.plannu.market.internal.providers;

import com.yelvo.plannu.market.Dividend;
import com.yelvo.plannu.market.History;
import com.yelvo.plannu.market.MarketAsset;
import com.yelvo.plannu.market.PricePoint;
import com.yelvo.plannu.market.Quote;
import com.yelvo.plannu.market.QuotedClass;
import com.yelvo.plannu.market.Rate;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/**
 * Answers of the providers, read defensively: none of them promises a format. Port of web/src/server/market/parse.ts.
 * Anything that is not the shape expected throws {@link MarketUnavailableException}.
 */
public final class MarketParsers {

	private static final Map<String, QuotedClass> B3_CLASS = Map.of("stock", QuotedClass.STOCK, "unit", QuotedClass.STOCK,
		"fii", QuotedClass.FII, "fi-agro", QuotedClass.FII, "fi-infra", QuotedClass.FII, "fip", QuotedClass.FII,
		"fidc", QuotedClass.FII, "etf", QuotedClass.ETF, "bdr", QuotedClass.BDR);

	private static final int FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS;
	private static final Pattern LIMITED = Pattern.compile("\\s*-?\\s*(DE )?RESPONSABILIDADE LIMITADA", FLAGS);
	private static final Pattern REAL_ESTATE = Pattern.compile("\\s*-?\\s*FUNDOS? DE INVESTIMENTOS? IMOBILI[ÁA]RIOS?", FLAGS);
	private static final Pattern SPACES = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
	private static final Pattern B3_SYMBOL = Pattern.compile("^[A-Z0-9]{4}\\d{1,2}$");
	private static final Pattern COIN = Pattern.compile("^([A-Z0-9]{1,15})-USD$");
	private static final Pattern BCB_DATE = Pattern.compile("^(\\d{2})/(\\d{2})/(\\d{4})$");
	private static final Pattern PLAIN_NUMBER = Pattern.compile("^[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?$");

	private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
	private static final DateTimeFormatter MOMENT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

	private MarketParsers() {
	}

	/** One page of the B3 list and how many pages there are. */
	public record B3Page(List<MarketAsset> assets, int pages) {
	}

	private static boolean isObject(JsonNode node) {
		return node != null && node.isObject();
	}

	private static List<JsonNode> list(JsonNode node) {
		List<JsonNode> out = new ArrayList<>();
		if (node != null && node.isArray()) {
			node.forEach(item -> {
				if (item.isObject()) {
					out.add(item);
				}
			});
		}
		return out;
	}

	private static Double price(JsonNode node) {
		return node != null && node.isNumber() && node.doubleValue() > 0 && Double.isFinite(node.doubleValue()) ? node.doubleValue() : null;
	}

	private static String text(JsonNode node) {
		return node != null && node.isString() ? node.asString() : null;
	}

	/** The legal words of a fund say nothing about which fund it is. */
	private static String tidyName(String name) {
		String out = LIMITED.matcher(name).replaceAll("");
		out = REAL_ESTATE.matcher(out).replaceAll("");
		return SPACES.matcher(out).replaceAll(" ").trim();
	}

	public static B3Page parseB3Page(JsonNode body) {
		if (!isObject(body) || !body.path("stocks").isArray()) {
			throw new MarketUnavailableException("Unexpected brapi answer");
		}
		List<MarketAsset> assets = new ArrayList<>();
		for (JsonNode s : list(body.get("stocks"))) {
			String stock = text(s.get("stock"));
			String symbol = stock == null ? "" : stock.toUpperCase(java.util.Locale.ROOT);
			QuotedClass assetClass = B3_CLASS.get(s.has("subType") ? subType(s.get("subType")) : "undefined");
			if (assetClass == null && "fund".equals(text(s.get("type")))) {
				assetClass = QuotedClass.FII;
			}
			// The fractional market (PETR4F) is the same paper.
			if (!B3_SYMBOL.matcher(symbol).matches() || assetClass == null) {
				continue;
			}
			JsonNode changeNode = s.get("change");
			Double change = changeNode != null && changeNode.isNumber() && Double.isFinite(changeNode.doubleValue())
				? changeNode.doubleValue() / 100 : null;
			String subsector = text(s.get("subsector"));
			String sector = subsector != null && !subsector.isBlank() ? jsTrim(subsector) : null;
			String rawName = text(s.get("name"));
			String name = rawName != null && !tidyName(rawName).isEmpty() ? tidyName(rawName) : symbol;
			assets.add(new MarketAsset(symbol, name, assetClass, price(s.get("close")), change, sector));
		}
		JsonNode pages = body.get("totalPages");
		return new B3Page(assets, pages != null && pages.isNumber() ? pages.intValue() : 1);
	}

	/** String(subType) of JavaScript: texts as they are, anything else is never a known kind. */
	private static String subType(JsonNode node) {
		return node.isString() ? node.asString() : "?";
	}

	/** String.prototype.trim: white space of any kind at both ends. */
	private static String jsTrim(String value) {
		return value.strip();
	}

	public static List<MarketAsset> parseCryptoSearch(JsonNode body) {
		if (!isObject(body)) {
			throw new MarketUnavailableException("Unexpected Yahoo answer");
		}
		List<MarketAsset> out = new ArrayList<>();
		for (JsonNode r : list(body.get("quotes"))) {
			String symbol = text(r.get("symbol"));
			Matcher match = "CRYPTOCURRENCY".equals(text(r.get("quoteType"))) && symbol != null ? COIN.matcher(symbol) : null;
			if (match == null || !match.matches()) {
				continue;
			}
			String name = text(r.get("longname")) != null ? text(r.get("longname"))
				: text(r.get("shortname")) != null ? text(r.get("shortname")) : match.group(1);
			out.add(new MarketAsset(match.group(1), name.replaceFirst(" USD$", ""), QuotedClass.CRYPTO, null, null, null));
		}
		return out;
	}

	private static JsonNode chartResult(JsonNode body) {
		JsonNode result = isObject(body) && isObject(body.get("chart")) ? firstObject(body.get("chart").get("result")) : null;
		if (result == null) {
			throw new MarketUnavailableException("Unexpected Yahoo answer");
		}
		return result;
	}

	private static JsonNode firstObject(JsonNode array) {
		List<JsonNode> objects = list(array);
		return objects.isEmpty() ? null : objects.get(0);
	}

	/** {@code fx} turns the currency of the quote into reais. */
	public static Quote parseQuote(JsonNode body, double fx, Instant now) {
		JsonNode meta = chartResult(body).get("meta");
		Double current = isObject(meta) ? price(meta.get("regularMarketPrice")) : null;
		if (current == null) {
			throw new MarketUnavailableException("No price in the Yahoo answer");
		}
		Double before = price(meta.get("chartPreviousClose")) != null ? price(meta.get("chartPreviousClose")) : price(meta.get("previousClose"));
		JsonNode time = meta.get("regularMarketTime");
		Instant at = time != null && time.isNumber() ? Instant.ofEpochMilli((long) (time.doubleValue() * 1000)) : now;
		return new Quote(current * fx, before == null ? null : before * fx, MOMENT.format(at));
	}

	/**
	 * Days with no close are skipped. {@code utc} for markets that never close, whose days turn at midnight UTC.
	 * {@code intraday} keeps every moment, as an ISO date and time, instead of one close a day.
	 */
	public static History parseHistory(JsonNode body, boolean utc, boolean intraday) {
		JsonNode result = chartResult(body);
		JsonNode stamps = result.get("timestamp");
		JsonNode indicators = result.get("indicators");
		JsonNode closes = isObject(indicators) ? first(list(indicators.get("quote")), "close") : null;
		Map<String, Double> byDay = new LinkedHashMap<>();
		if (stamps != null && stamps.isArray()) {
			for (int i = 0; i < stamps.size(); i++) {
				JsonNode t = stamps.get(i);
				Double value = closes != null && closes.isArray() && i < closes.size() ? price(closes.get(i)) : null;
				if (t.isNumber() && value != null) {
					long seconds = (long) t.doubleValue();
					String day = intraday ? MOMENT.format(Instant.ofEpochSecond(seconds))
						: utc ? Instant.ofEpochSecond(seconds).atOffset(ZoneOffset.UTC).toLocalDate().toString()
							: brasiliaDay(seconds).toString();
					byDay.put(day, value);
				}
			}
		}
		JsonNode events = result.get("events");
		List<Dividend> dividends = new ArrayList<>();
		if (isObject(events) && isObject(events.get("dividends"))) {
			List<JsonNode> values = new ArrayList<>();
			events.get("dividends").forEach(values::add);
			for (JsonNode d : values) {
				Double amount = d.isObject() ? price(d.get("amount")) : null;
				JsonNode date = d.isObject() ? d.get("date") : null;
				if (date != null && date.isNumber() && amount != null) {
					dividends.add(new Dividend(brasiliaDay((long) date.doubleValue()), amount));
				}
			}
		}
		dividends.sort(Comparator.comparing(Dividend::date).reversed());
		List<PricePoint> points = new ArrayList<>();
		byDay.forEach((date, value) -> points.add(new PricePoint(date, value)));
		return new History(points, dividends);
	}

	private static JsonNode first(List<JsonNode> objects, String field) {
		return objects.isEmpty() ? null : objects.get(0).get(field);
	}

	private static LocalDate brasiliaDay(long seconds) {
		return LocalDate.ofInstant(Instant.ofEpochSecond(seconds), BRASILIA);
	}

	/** "dd/mm/aaaa" and a percentage as text, with a point. */
	public static List<Rate> parseRates(JsonNode body) {
		if (body == null || !body.isArray()) {
			throw new MarketUnavailableException("Unexpected Banco Central answer");
		}
		List<Rate> out = new ArrayList<>();
		for (JsonNode r : list(body)) {
			String date = text(r.get("data"));
			Matcher match = date == null ? null : BCB_DATE.matcher(date);
			String valor = text(r.get("valor"));
			if (match == null || !match.matches() || valor == null || !PLAIN_NUMBER.matcher(valor.strip()).matches()) {
				continue;
			}
			try {
				LocalDate day = LocalDate.of(Integer.parseInt(match.group(3)), Integer.parseInt(match.group(2)), Integer.parseInt(match.group(1)));
				out.add(new Rate(day, Double.parseDouble(valor.strip()) / 100));
			}
			catch (java.time.DateTimeException e) {
				// A day that does not exist is a row the provider got wrong.
			}
		}
		return out;
	}

}
